using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Superheroes.Api.Auth;
using Superheroes.Api.Battles;
using Superheroes.Api.Data;

namespace Superheroes.Api.Me;

public record MeResponse(int Id, string Email, string Name, string? SelectedHeroId, int Xp, int Wins, int Level, int NextLevelXp);
public record SelectHeroRequest(string? HeroId);
public record PowerupDto(string PowerName, string Title, int AddPowerfull, int Quantity);
public record AddPowerupRequest(string? PowerName, string? Title, int AddPowerfull);
public record UsePowerupRequest(string? PowerName);
public record BattleDto(int Id, string HeroId, string HeroName, string? OpponentId, string OpponentName, bool Win, bool Draw, int Xp, DateTimeOffset FoughtAt)
{
	public static BattleDto From(Battle b) => new(b.Id, b.HeroId, b.HeroName, b.OpponentId, b.OpponentName, b.Win, b.Draw, b.Xp, b.FoughtAt);
}
public record AddBattleRequest(string? HeroId, string? HeroName, string? OpponentName, bool? Win);

/// <summary>The signed-in user's profile, favourite heroes, power-ups and battle history.</summary>
public static class MeEndpoints
{
	/// <summary>The six power-ups of the game: power stat → title (PowerupsNames / PowerupsTitles in the front end).</summary>
	public static readonly IReadOnlyDictionary<string, string> PowerupCatalog = new Dictionary<string, string>
	{
		["combat"] = "Ironman nano armor",
		["durability"] = "Captain America shield",
		["intelligence"] = "Dr. Strange's cloak",
		["power"] = "Mjolnir",
		["speed"] = "Flash boots",
		["strength"] = "Green lantern's ring"
	};

	/// <summary>Every power-up adds this much to its stat (the front end's battle reward).</summary>
	public const int PowerupBonus = 10;

	public const int MaxHeroJsonBytes = 16 * 1024;

	/// <summary>Only the newest battles are kept, so one account cannot grow the table without limit.</summary>
	public const int MaxBattlesPerUser = 100;

	/// <summary>The SuperHero API has 731 heroes; a user can keep up to this many as favourites.</summary>
	public const int MaxFavouritesPerUser = 50;

	public static void MapMeEndpoints(this IEndpointRouteBuilder app)
	{
		var me = app.MapGroup("/api/me").WithTags("Me").RequireAuthorization();

		me.MapGet("/", GetMe);
		me.MapGet("/favourites", GetFavourites);
		me.MapPost("/favourites", AddFavourite);
		me.MapDelete("/favourites/{heroId}", RemoveFavourite);
		me.MapPut("/selected-hero", SelectHero);
		me.MapGet("/powerups", GetPowerups);
		me.MapPost("/powerups", AddPowerup);
		me.MapPost("/powerups/use", UsePowerup);
		me.MapGet("/battles", GetBattles);
		me.MapPost("/battles", AddBattle);
	}

	private static async Task<IResult> GetMe(HttpContext context, AppDbContext db)
	{
		var userId = context.User.UserId();
		var user = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId);
		var level = BattleRules.LevelFor(user.Xp);

		return Results.Ok(new MeResponse(user.Id, user.Email, user.Name, user.SelectedHeroId, user.Xp, user.Wins, level, BattleRules.XpToReach(level + 1)));
	}

	private static async Task<IResult> GetFavourites(HttpContext context, AppDbContext db)
	{
		var userId = context.User.UserId();
		var heroes = await db.FavouriteHeroes.Where(h => h.UserId == userId).OrderBy(h => h.AddedAt).Select(h => h.Data).ToListAsync();

		return Results.Ok(heroes.Select(data => JsonNode.Parse(data)));
	}

	/// <summary>Body: a hero object as the SuperHero API returns it (at least "id" and "name").</summary>
	private static async Task<IResult> AddFavourite(HttpContext context, JsonElement hero, AppDbContext db, TimeProvider time)
	{
		var heroId = hero.ValueKind == JsonValueKind.Object && hero.TryGetProperty("id", out var id) && id.ValueKind == JsonValueKind.String
			? id.GetString()
			: null;
		var hasName = hero.ValueKind == JsonValueKind.Object && hero.TryGetProperty("name", out var name) && name.ValueKind == JsonValueKind.String;
		var data = hero.GetRawText();
		// Hero ids in the SuperHero API are numbers 1–731 sent as strings.
		if (!int.TryParse(heroId, System.Globalization.NumberStyles.None, null, out var numericId) || numericId is < 1 or > 1000 || !hasName)
		{
			return Results.ValidationProblem(new Dictionary<string, string[]> { ["hero"] = ["A hero needs a numeric string \"id\" (1–1000) and a \"name\"."] });
		}
		heroId = numericId.ToString(); // "070" and "70" are the same hero
		if (System.Text.Encoding.UTF8.GetByteCount(data) > MaxHeroJsonBytes)
		{
			return Results.ValidationProblem(new Dictionary<string, string[]> { ["hero"] = ["Hero data is too large."] });
		}

		var userId = context.User.UserId();
		if (await db.FavouriteHeroes.CountAsync(h => h.UserId == userId) >= MaxFavouritesPerUser)
		{
			return Results.ValidationProblem(new Dictionary<string, string[]> { ["hero"] = [$"At most {MaxFavouritesPerUser} favourite heroes."] });
		}
		if (await db.FavouriteHeroes.AnyAsync(h => h.UserId == userId && h.HeroId == heroId))
		{
			return Results.Problem("This hero is already in favourites.", statusCode: StatusCodes.Status409Conflict);
		}

		db.FavouriteHeroes.Add(new FavouriteHero { UserId = userId, HeroId = heroId, Data = data, AddedAt = time.GetUtcNow() });
		try
		{
			await db.SaveChangesAsync();
		}
		catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
		{
			// The same hero added twice at the same moment: the primary key wins.
			return Results.Problem("This hero is already in favourites.", statusCode: StatusCodes.Status409Conflict);
		}

		return Results.Created($"/api/me/favourites/{heroId}", JsonNode.Parse(data));
	}

	private static async Task<IResult> RemoveFavourite(HttpContext context, string heroId, AppDbContext db)
	{
		var userId = context.User.UserId();
		var removed = await db.FavouriteHeroes.Where(h => h.UserId == userId && h.HeroId == heroId).ExecuteDeleteAsync();
		if (removed == 0)
		{
			return Results.NotFound();
		}
		await db.Users
			.Where(u => u.Id == userId && u.SelectedHeroId == heroId)
			.ExecuteUpdateAsync(s => s.SetProperty(u => u.SelectedHeroId, (string?)null));

		return Results.NoContent();
	}

	private static async Task<IResult> SelectHero(HttpContext context, SelectHeroRequest request, AppDbContext db)
	{
		// One statement: the favourite row is locked (FOR SHARE) until the selection is saved,
		// so a concurrent removal waits and then clears the selection.
		var userId = context.User.UserId();
		var updated = await db.Database.ExecuteSqlAsync($"""
			UPDATE users SET selected_hero_id = {request.HeroId}
			WHERE id = {userId}
				AND EXISTS (SELECT 1 FROM favourite_heroes WHERE user_id = {userId} AND hero_id = {request.HeroId} FOR SHARE)
			""");
		if (updated == 0)
		{
			return Results.ValidationProblem(new Dictionary<string, string[]> { ["heroId"] = ["Only a favourite hero can be selected."] });
		}

		return Results.NoContent();
	}

	private static async Task<IResult> GetPowerups(HttpContext context, AppDbContext db)
	{
		var userId = context.User.UserId();
		var powerups = await db.Powerups
			.Where(p => p.UserId == userId)
			.OrderBy(p => p.PowerName)
			.Select(p => new PowerupDto(p.PowerName, p.Title, p.AddPowerfull, p.Quantity))
			.ToListAsync();

		return Results.Ok(powerups);
	}

	/// <summary>Adds one power-up. Only for the front end from before stage 4; removed once it uses /api/battles.</summary>
	private static async Task<IResult> AddPowerup(HttpContext context, AddPowerupRequest request, AppDbContext db)
	{
		// Only the six catalog power-ups exist, so a user has at most six rows.
		var title = (request.Title ?? "").Trim();
		if (request.PowerName is null
			|| !PowerupCatalog.TryGetValue(request.PowerName, out var catalogTitle)
			|| title != catalogTitle
			|| request.AddPowerfull != PowerupBonus)
		{
			return Results.ValidationProblem(new Dictionary<string, string[]>
			{
				["powerup"] = [$"Unknown power-up. Use one of: {string.Join("; ", PowerupCatalog.Select(p => $"{p.Key} = {p.Value}"))}, addPowerfull {PowerupBonus}."]
			});
		}

		var powerup = await GivePowerup(db, context.User.UserId(), request.PowerName, title);

		return Results.Ok(new PowerupDto(powerup.PowerName, powerup.Title, powerup.AddPowerfull, powerup.Quantity));
	}

	/// <summary>One atomic upsert, so two rewards at the same moment both count.</summary>
	internal static async Task<Powerup> GivePowerup(AppDbContext db, int userId, string powerName, string title)
	{
		var powerups = await db.Powerups
			.FromSql($"""
				INSERT INTO powerups (user_id, power_name, title, add_powerfull, quantity)
				VALUES ({userId}, {powerName}, {title}, {PowerupBonus}, 1)
				ON CONFLICT (user_id, power_name, title) DO UPDATE SET quantity = powerups.quantity + 1
				RETURNING *
				""")
			.AsNoTracking()
			.ToListAsync();

		return powerups.Single();
	}

	/// <summary>Spends one power-up of the given stat; the row disappears at 0.</summary>
	private static async Task<IResult> UsePowerup(HttpContext context, UsePowerupRequest request, AppDbContext db)
	{
		// One atomic decrement that never goes below 0, so the same power-up cannot be spent twice.
		var userId = context.User.UserId();
		var powerups = await db.Powerups
			.FromSql($"""
				UPDATE powerups SET quantity = quantity - 1
				WHERE (user_id, power_name, title) = (
					SELECT user_id, power_name, title FROM powerups
					WHERE user_id = {userId} AND power_name = {request.PowerName} AND quantity > 0
					ORDER BY title LIMIT 1 FOR UPDATE)
				RETURNING *
				""")
			.AsNoTracking()
			.ToListAsync();
		if (powerups.Count == 0)
		{
			return Results.NotFound();
		}
		var powerup = powerups.Single();
		await db.Powerups.Where(p => p.UserId == userId && p.Quantity <= 0).ExecuteDeleteAsync();

		return Results.Ok(new PowerupDto(powerup.PowerName, powerup.Title, powerup.AddPowerfull, powerup.Quantity));
	}

	private static async Task<IResult> GetBattles(HttpContext context, AppDbContext db)
	{
		var userId = context.User.UserId();
		var battles = await db.Battles
			.AsNoTracking()
			.Where(b => b.UserId == userId)
			.OrderByDescending(b => b.FoughtAt)
			.ThenByDescending(b => b.Id)
			.Take(MaxBattlesPerUser)
			.ToListAsync();

		return Results.Ok(battles.Select(BattleDto.From));
	}

	/// <summary>
	/// Saves a battle result the client decided; it never adds XP or wins. Only for the front end from
	/// before stage 4; removed once it uses /api/battles.
	/// </summary>
	private static async Task<IResult> AddBattle(HttpContext context, AddBattleRequest request, AppDbContext db, TimeProvider time)
	{
		var heroId = (request.HeroId ?? "").Trim();
		var heroName = (request.HeroName ?? "").Trim();
		var opponentName = (request.OpponentName ?? "").Trim();
		if (heroId.Length is 0 or > 10 || heroName.Length is 0 or > 100 || opponentName.Length is 0 or > 100 || request.Win is null)
		{
			return Results.ValidationProblem(new Dictionary<string, string[]>
			{
				["battle"] = ["heroId (1–10), heroName and opponentName (1–100 characters) and win are required."]
			});
		}

		var battle = new Battle
		{
			UserId = context.User.UserId(),
			HeroId = heroId,
			HeroName = heroName,
			OpponentName = opponentName,
			Win = request.Win.Value,
			FoughtAt = time.GetUtcNow()
		};
		await SaveBattle(db, battle);

		return Results.Created("/api/me/battles", BattleDto.From(battle));
	}

	/// <summary>Stores a battle and drops the user's oldest ones over the limit.</summary>
	internal static async Task SaveBattle(AppDbContext db, Battle battle)
	{
		db.Battles.Add(battle);
		await db.SaveChangesAsync();
		await db.Battles
			.Where(b => b.UserId == battle.UserId)
			.OrderByDescending(b => b.FoughtAt)
			.ThenByDescending(b => b.Id)
			.Skip(MaxBattlesPerUser)
			.ExecuteDeleteAsync();
	}
}
