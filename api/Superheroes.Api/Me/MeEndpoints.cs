using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Superheroes.Api.Auth;
using Superheroes.Api.Battles;
using Superheroes.Api.Data;
using Superheroes.Api.Heroes;

namespace Superheroes.Api.Me;

public record MeResponse(int Id, string Email, string Name, string? SelectedHeroId, int Xp, int Wins, int Level, int NextLevelXp);
public record SelectHeroRequest(string? HeroId);
public record PowerupDto(string PowerName, string Title, int AddPowerfull, int Quantity);

/// <summary>The signed-in user's profile, favourite heroes, power-ups and battle history.</summary>
public static class MeEndpoints
{
	public const int MaxHeroJsonBytes = 16 * 1024;

	/// <summary>A user can keep up to this many favourites.</summary>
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
		me.MapGet("/battles", GetBattles);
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
		if (!HeroId.TryParse(heroId, HeroId.Max, out var numericId) || !hasName)
		{
			return Results.ValidationProblem(new Dictionary<string, string[]> { ["hero"] = [$"A hero needs a numeric string \"id\" (1–{HeroId.Max}) and a \"name\"."] });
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

	private static async Task<IResult> GetBattles(HttpContext context, AppDbContext db)
	{
		var userId = context.User.UserId();
		var battles = await db.Battles
			.AsNoTracking()
			.Where(b => b.UserId == userId)
			.OrderByDescending(b => b.FoughtAt)
			.ThenByDescending(b => b.Id)
			.Take(BattleStore.MaxBattlesPerUser)
			.ToListAsync();

		return Results.Ok(battles.Select(BattleDto.From));
	}
}
