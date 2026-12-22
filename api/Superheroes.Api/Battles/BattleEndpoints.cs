using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Superheroes.Api.Auth;
using Superheroes.Api.Data;
using Superheroes.Api.Heroes;

namespace Superheroes.Api.Battles;

/// <summary>A battle waiting for the player: the opponent as the SuperHero API returns it.</summary>
public record PendingBattleDto(int Id, JsonNode? Opponent);
/// <summary>Powerups: power stat → how many to spend in this fight.</summary>
public record FightRequest(string? HeroId, Dictionary<string, int>? Powerups);
public record BattleDto(int Id, string HeroId, string HeroName, string? OpponentId, string OpponentName, bool Win, bool Draw, int Xp, DateTimeOffset FoughtAt)
{
	public static BattleDto From(Battle b) => new(b.Id, b.HeroId, b.HeroName, b.OpponentId, b.OpponentName, b.Win, b.Draw, b.Xp, b.FoughtAt);
}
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
	public const int LeaderboardSize = 10;

	private const int MaxSpendPerPowerup = 1000;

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
		var pending = await db.FindPending(userId, ct);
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

			await db.AddPending(userId, opponent, time.GetUtcNow(), ct);
			pending = await db.FindPending(userId, ct);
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
		var spends = request.Powerups ?? [];
		if (!HeroId.TryParse(request.HeroId, HeroId.Last, out var heroId))
		{
			return Invalid("heroId", $"Choose a hero: an id from 1 to {HeroId.Last}.");
		}
		if (spends.Any(spend => !PowerupCatalog.Titles.ContainsKey(spend.Key) || spend.Value is < 1 or > MaxSpendPerPowerup))
		{
			return Invalid("powerups", $"Power-ups are {string.Join(", ", PowerupCatalog.Titles.Keys)}, at least 1 of each.");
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
		// Leaving without a commit rolls everything back, so the battle is still waiting.
		var userId = context.User.UserId();
		await using var transaction = await db.Database.BeginTransactionAsync(CancellationToken.None);
		if (await db.TakePending(id, userId) is not { } pending)
		{
			return AlreadyFought();
		}
		if (await db.SpendPowerups(userId, spends) is { } missing)
		{
			return Invalid("powerups", $"Not enough power-ups for {missing}.");
		}

		var opponent = Fighter.Parse(pending.Opponent)!;
		var fight = BattleRules.Fight(hero.Total + spends.Values.Sum() * PowerupCatalog.Bonus, opponent.Total, random);
		foreach (var powerName in fight.Rewards)
		{
			await db.GivePowerup(userId, powerName, PowerupCatalog.Titles[powerName]);
		}
		var battle = new Battle
		{
			UserId = userId,
			HeroId = hero.Id,
			HeroName = hero.Name,
			OpponentId = opponent.Id,
			OpponentName = opponent.Name,
			Win = fight.Outcome == BattleOutcome.Win,
			Draw = fight.Outcome == BattleOutcome.Draw,
			Xp = BattleRules.XpFor(fight.Outcome),
			FoughtAt = time.GetUtcNow()
		};
		await db.SaveBattle(battle);
		var totalXp = await db.AddProgress(battle);
		await transaction.CommitAsync(CancellationToken.None);

		var level = BattleRules.LevelFor(totalXp);
		var rewards = fight.Rewards.Select(powerName => new RewardDto(powerName, PowerupCatalog.Titles[powerName])).ToList();

		return Results.Ok(new FightResultDto(BattleDto.From(battle), fight.HeroTotal, fight.OpponentTotal, rewards, totalXp, level, BattleRules.XpToReach(level + 1)));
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

	/// <summary>A random hero whose six stats are all known, as the SuperHero API's JSON.</summary>
	private static async Task<string?> PickOpponent(SuperHeroClient heroes, Random random, CancellationToken ct)
	{
		for (var attempt = 0; attempt < OpponentAttempts; attempt++)
		{
			var json = await heroes.GetByIdAsync(random.Next(1, HeroId.Last + 1), ct);
			if (Fighter.Parse(json) is { HasAllStats: true })
			{
				return json;
			}
		}

		return null;
	}

	private static IResult Invalid(string field, string message) =>
		Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });

	private static IResult AlreadyFought() =>
		Results.Problem("This battle is already over. Start a new one.", statusCode: StatusCodes.Status409Conflict);
}
