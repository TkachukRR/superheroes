using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Superheroes.Api.Auth;
using Superheroes.Api.Data;
using Superheroes.Api.Heroes;
using Superheroes.Api.Me;

namespace Superheroes.Api.Battles;

/// <summary>A battle waiting for the player: the opponent as the SuperHero API returns it.</summary>
public record PendingBattleDto(int Id, JsonNode? Opponent);
/// <summary>Powerups: power stat → how many to spend in this fight.</summary>
public record FightRequest(string? HeroId, Dictionary<string, int>? Powerups);
public record RewardDto(string PowerName, string Title);
public record FightResultDto(BattleDto Battle, int HeroTotal, int OpponentTotal, IReadOnlyList<RewardDto> Rewards, int Xp, int Level, int NextLevelXp);
public record LeaderDto(string Name, int Level, int Xp, int Wins);

/// <summary>
/// Battles resolved on the server, so XP and the leaderboard cannot be faked from the browser:
/// the server picks the opponent, reads both heroes' stats itself, rolls the bonuses and stores the result.
/// </summary>
public static class BattleEndpoints
{
	public const string RateLimitPolicy = "battles";
	public const int MaxHeroId = 731;
	public const int LeaderboardSize = 10;

	/// <summary>Some heroes have no stats; the server tries this many random ones before giving up.</summary>
	private const int OpponentAttempts = 10;

	public static void MapBattleEndpoints(this IEndpointRouteBuilder app)
	{
		var battles = app.MapGroup("/api/battles").WithTags("Battles").RequireAuthorization().RequireRateLimiting(RateLimitPolicy);
		battles.MapPost("/", Start);
		battles.MapPost("/{id:int}/fight", Fight);

		app.MapGet("/api/leaderboard", GetLeaderboard).WithTags("Leaderboard").RequireRateLimiting(RateLimitPolicy);
	}

	/// <summary>
	/// Returns the waiting battle, or starts one with a random opponent. The opponent stays until it is
	/// fought, so reloading the page does not give a weaker one.
	/// </summary>
	private static async Task<IResult> Start(HttpContext context, AppDbContext db, SuperHeroClient heroes, Random random, TimeProvider time, CancellationToken ct)
	{
		var userId = context.User.UserId();
		var pending = await FindPending(db, userId, ct);
		if (pending is null)
		{
			string? opponent;
			try
			{
				opponent = await PickOpponent(heroes, random, ct);
			}
			catch (UpstreamUnavailableException e)
			{
				return Results.Problem(e.Message, statusCode: StatusCodes.Status502BadGateway);
			}
			if (opponent is null)
			{
				return Results.Problem("Could not find an opponent.", statusCode: StatusCodes.Status502BadGateway);
			}

			// Two starts at the same moment: the first one wins and both get its opponent.
			await db.Database.ExecuteSqlAsync($"""
				INSERT INTO pending_battles (user_id, opponent, created_at)
				VALUES ({userId}, {opponent}::jsonb, {time.GetUtcNow()})
				ON CONFLICT (user_id) DO NOTHING
				""", ct);
			pending = await FindPending(db, userId, ct);
			if (pending is null)
			{
				// Fought from another tab in between.
				return AlreadyFought();
			}
		}

		return Results.Ok(new PendingBattleDto(pending.Id, JsonNode.Parse(pending.Opponent)));
	}

	private static async Task<IResult> Fight(int id, FightRequest request, HttpContext context, AppDbContext db, SuperHeroClient heroes, Random random, TimeProvider time, CancellationToken ct)
	{
		if (!int.TryParse(request.HeroId, System.Globalization.NumberStyles.None, null, out var heroId) || heroId is < 1 or > MaxHeroId)
		{
			return Results.ValidationProblem(new Dictionary<string, string[]> { ["heroId"] = [$"Choose a hero: an id from 1 to {MaxHeroId}."] });
		}
		var spends = request.Powerups ?? [];
		if (spends.Any(spend => !MeEndpoints.PowerupCatalog.ContainsKey(spend.Key) || spend.Value is < 1 or > 1000))
		{
			return Results.ValidationProblem(new Dictionary<string, string[]>
			{
				["powerups"] = [$"Power-ups are {string.Join(", ", MeEndpoints.PowerupCatalog.Keys)}, at least 1 of each."]
			});
		}

		// The stats come from the SuperHero API, not from the client. Asked before the transaction, which stays short.
		Fighter? hero;
		try
		{
			hero = Fighter.Parse(await heroes.GetByIdAsync(heroId, ct));
		}
		catch (UpstreamUnavailableException e)
		{
			return Results.Problem(e.Message, statusCode: StatusCodes.Status502BadGateway);
		}
		if (hero is null)
		{
			return Results.Problem("The SuperHero API did not return this hero.", statusCode: StatusCodes.Status502BadGateway);
		}

		// From here on the request is not cancelled halfway: the fight is stored or it did not happen.
		var userId = context.User.UserId();
		await using var transaction = await db.Database.BeginTransactionAsync(CancellationToken.None);

		// Deleting the waiting battle is what makes it count once: a second request finds nothing.
		var deleted = await db.PendingBattles
			.FromSql($"DELETE FROM pending_battles WHERE id = {id} AND user_id = {userId} RETURNING *")
			.AsNoTracking()
			.ToListAsync(CancellationToken.None);
		if (deleted.Count == 0)
		{
			return AlreadyFought();
		}
		var opponent = Fighter.Parse(deleted.Single().Opponent)!;

		foreach (var (powerName, count) in spends.OrderBy(spend => spend.Key, StringComparer.Ordinal))
		{
			var spent = await db.Powerups
				.Where(p => p.UserId == userId && p.PowerName == powerName && p.Quantity >= count)
				.ExecuteUpdateAsync(s => s.SetProperty(p => p.Quantity, p => p.Quantity - count), CancellationToken.None);
			if (spent == 0)
			{
				// Leaving without a commit rolls everything back: the battle is still waiting.
				return Results.ValidationProblem(new Dictionary<string, string[]> { ["powerups"] = [$"Not enough power-ups for {powerName}."] });
			}
		}
		await db.Powerups.Where(p => p.UserId == userId && p.Quantity <= 0).ExecuteDeleteAsync(CancellationToken.None);

		var heroTotal = hero.Total + spends.Values.Sum() * MeEndpoints.PowerupBonus + random.Next(BattleRules.MaxRandomBonus + 1);
		var opponentTotal = opponent.Total + random.Next(BattleRules.MaxRandomBonus + 1);
		var outcome = BattleRules.Resolve(heroTotal, opponentTotal);
		var win = outcome == BattleOutcome.Win;
		var xp = BattleRules.XpFor(outcome);

		var rewards = new List<RewardDto>();
		if (win)
		{
			for (var left = random.Next(BattleRules.MaxRewards + 1); left > 0; left--)
			{
				var (powerName, title) = MeEndpoints.PowerupCatalog.ElementAt(random.Next(MeEndpoints.PowerupCatalog.Count));
				rewards.Add(new RewardDto(powerName, title));
			}
			foreach (var reward in rewards)
			{
				await MeEndpoints.GivePowerup(db, userId, reward.PowerName, reward.Title);
			}
		}

		var battle = new Battle
		{
			UserId = userId,
			HeroId = hero.Id,
			HeroName = hero.Name,
			OpponentId = opponent.Id,
			OpponentName = opponent.Name,
			Win = win,
			Draw = outcome == BattleOutcome.Draw,
			Xp = xp,
			FoughtAt = time.GetUtcNow()
		};
		await MeEndpoints.SaveBattle(db, battle);

		await db.Users
			.Where(u => u.Id == userId)
			.ExecuteUpdateAsync(s => s.SetProperty(u => u.Xp, u => u.Xp + xp).SetProperty(u => u.Wins, u => u.Wins + (win ? 1 : 0)), CancellationToken.None);
		var totalXp = await db.Users.Where(u => u.Id == userId).Select(u => u.Xp).SingleAsync(CancellationToken.None);
		await transaction.CommitAsync(CancellationToken.None);

		var level = BattleRules.LevelFor(totalXp);

		return Results.Ok(new FightResultDto(BattleDto.From(battle), heroTotal, opponentTotal, rewards, totalXp, level, BattleRules.XpToReach(level + 1)));
	}

	/// <summary>Public, so it holds no emails, not even a part of one. The shared demo account does not compete.</summary>
	private static async Task<IResult> GetLeaderboard(AppDbContext db, CancellationToken ct)
	{
		var leaders = await db.Users
			.Where(u => u.Xp > 0 && u.Email != DemoUser.Email)
			.OrderByDescending(u => u.Xp)
			.ThenByDescending(u => u.Wins)
			.ThenBy(u => u.Id)
			.Take(LeaderboardSize)
			.Select(u => new { u.Id, u.Name, u.Email, u.Xp, u.Wins })
			.ToListAsync(ct);

		return Results.Ok(leaders.Select(u => new LeaderDto(PublicName(u.Id, u.Name, u.Email), BattleRules.LevelFor(u.Xp), u.Xp, u.Wins)));
	}

	/// <summary>Registration without a name takes the part of the email before "@", which is not for the public.</summary>
	private static string PublicName(int id, string name, string email) =>
		name.Contains('@') || name.Equals(email[..email.IndexOf('@')], StringComparison.OrdinalIgnoreCase) ? $"Player {id}" : name;

	private static Task<PendingBattle?> FindPending(AppDbContext db, int userId, CancellationToken ct) =>
		db.PendingBattles.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == userId, ct);

	/// <summary>A random hero whose six stats are all known, as the SuperHero API's JSON.</summary>
	private static async Task<string?> PickOpponent(SuperHeroClient heroes, Random random, CancellationToken ct)
	{
		for (var attempt = 0; attempt < OpponentAttempts; attempt++)
		{
			var json = await heroes.GetByIdAsync(random.Next(1, MaxHeroId + 1), ct);
			if (Fighter.Parse(json) is { HasAllStats: true })
			{
				return json;
			}
		}

		return null;
	}

	private static IResult AlreadyFought() =>
		Results.Problem("This battle is already over. Start a new one.", statusCode: StatusCodes.Status409Conflict);
}
