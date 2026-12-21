namespace Superheroes.Api.Data;

public class User
{
	public int Id { get; set; }
	public required string Email { get; set; }
	public required string Name { get; set; }
	public required string PasswordHash { get; set; }

	/// <summary>Part of every JWT; logout increments it, so older tokens stop working.</summary>
	public int TokenVersion { get; set; }

	public string? SelectedHeroId { get; set; }

	/// <summary>Only battles resolved by the server add XP and wins. The level is derived from XP.</summary>
	public int Xp { get; set; }

	/// <summary>Counted here because only the newest battles are kept.</summary>
	public int Wins { get; set; }

	public DateTimeOffset CreatedAt { get; set; }

	public List<FavouriteHero> Favourites { get; set; } = [];
	public List<Powerup> Powerups { get; set; } = [];
	public List<Battle> Battles { get; set; } = [];
}

/// <summary>A hero the user added to favourites, with the hero data from the SuperHero API as JSON.</summary>
public class FavouriteHero
{
	public int UserId { get; set; }
	public required string HeroId { get; set; }
	public required string Data { get; set; }
	public DateTimeOffset AddedAt { get; set; }
}

public class Powerup
{
	public int UserId { get; set; }
	public required string PowerName { get; set; }
	public required string Title { get; set; }
	public int AddPowerfull { get; set; }
	public int Quantity { get; set; }
}

public class Battle
{
	public int Id { get; set; }
	public int UserId { get; set; }
	public required string HeroId { get; set; }
	public required string HeroName { get; set; }
	public required string OpponentName { get; set; }

	/// <summary>Null for battles from before stage 4.</summary>
	public string? OpponentId { get; set; }

	public bool Win { get; set; }
	public bool Draw { get; set; }
	public int Xp { get; set; }
	public DateTimeOffset FoughtAt { get; set; }
}

/// <summary>A battle that has an opponent but is not fought yet; at most one per user.</summary>
public class PendingBattle
{
	public int Id { get; set; }
	public int UserId { get; set; }

	/// <summary>The opponent as the SuperHero API returned it (JSON).</summary>
	public required string Opponent { get; set; }

	public DateTimeOffset CreatedAt { get; set; }
}
