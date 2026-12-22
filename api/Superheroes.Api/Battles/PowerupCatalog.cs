namespace Superheroes.Api.Battles;

/// <summary>The six power-ups of the game.</summary>
public static class PowerupCatalog
{
	/// <summary>Every power-up adds this much to its stat.</summary>
	public const int Bonus = 10;

	/// <summary>Power stat → title (PowerStat / PowerupTitle in the front end).</summary>
	public static readonly IReadOnlyDictionary<string, string> Titles = new Dictionary<string, string>
	{
		["combat"] = "Ironman nano armor",
		["durability"] = "Captain America shield",
		["intelligence"] = "Dr. Strange's cloak",
		["power"] = "Mjolnir",
		["speed"] = "Flash boots",
		["strength"] = "Green lantern's ring"
	};
}
