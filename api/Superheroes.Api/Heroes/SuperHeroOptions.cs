namespace Superheroes.Api.Heroes;

public class SuperHeroOptions
{
	public string BaseUrl { get; set; } = "https://www.superheroapi.com";

	/// <summary>Personal SuperHero API token. Comes from the SuperHero__Token environment variable.</summary>
	public string Token { get; set; } = "";

	public TimeSpan CacheDuration { get; set; } = TimeSpan.FromHours(24);

	/// <summary>Cache limit in characters of cached JSON (about 32 MB as .NET strings).</summary>
	public const long DefaultCacheSizeLimit = 16 * 1024 * 1024;

	public TimeSpan Timeout { get; set; } = TimeSpan.FromSeconds(15);
}
