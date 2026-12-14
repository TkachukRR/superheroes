namespace Superheroes.Api.Heroes;

public class SuperHeroOptions
{
	public string BaseUrl { get; set; } = "https://www.superheroapi.com";

	/// <summary>Personal SuperHero API token. Comes from the SuperHero__Token environment variable.</summary>
	public string Token { get; set; } = "";

	public TimeSpan CacheDuration { get; set; } = TimeSpan.FromHours(24);

	public TimeSpan Timeout { get; set; } = TimeSpan.FromSeconds(15);
}
