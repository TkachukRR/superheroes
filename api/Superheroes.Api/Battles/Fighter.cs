using System.Text.Json;
using Superheroes.Api.Me;

namespace Superheroes.Api.Battles;

/// <summary>What a battle needs from a hero, read from the SuperHero API's answer (never from the client).</summary>
public record Fighter(string Id, string Name, int Total, bool HasAllStats)
{
	/// <summary>Null when the answer is not a hero (the API answers 200 with "response": "error" for an unknown id).</summary>
	public static Fighter? Parse(string json)
	{
		using var document = JsonDocument.Parse(json);
		var hero = document.RootElement;
		if (Text(hero, "id") is not { } id || Text(hero, "name") is not { } name)
		{
			return null;
		}

		// The stats are numbers sent as strings; the API sends "null" for a stat it does not know.
		var stats = MeEndpoints.PowerupCatalog.Keys
			.Select(stat => hero.TryGetProperty("powerstats", out var all) && all.ValueKind == JsonValueKind.Object ? Text(all, stat) : null)
			.Select(value => int.TryParse(value, System.Globalization.NumberStyles.None, null, out var number) ? number : (int?)null)
			.ToList();

		return new Fighter(id, name, stats.Sum(stat => stat ?? 0), stats.All(stat => stat is not null));
	}

	private static string? Text(JsonElement element, string property) =>
		element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
}
