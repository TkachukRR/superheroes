using System.Globalization;

namespace Superheroes.Api.Heroes;

/// <summary>Hero ids of the SuperHero API: numbers sent as strings.</summary>
public static class HeroId
{
	/// <summary>The last hero the SuperHero API has today. Battles use only ids up to this one.</summary>
	public const int Last = 731;

	/// <summary>The highest id accepted for reading and favourites, with room for heroes added later.</summary>
	public const int Max = 1000;

	/// <summary>Digits only, so "070" is hero 70, and "+70" or " 70" is not an id.</summary>
	public static bool TryParse(string? text, int max, out int id) =>
		int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out id) && id >= 1 && id <= max;
}
