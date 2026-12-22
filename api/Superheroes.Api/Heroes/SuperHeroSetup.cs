using Microsoft.Extensions.Options;

namespace Superheroes.Api.Heroes;

public static class SuperHeroSetup
{
	/// <summary>The client of the public SuperHero API and the cache of its answers.</summary>
	public static IServiceCollection AddSuperHeroClient(this IServiceCollection services, IConfiguration config)
	{
		services.Configure<SuperHeroOptions>(config.GetSection("SuperHero"));
		// The cache holds SuperHero API answers only. Each entry's size is its length in characters,
		// so the limit keeps the cache well inside the 512 MB of a free Render instance.
		services.AddMemoryCache(cache =>
			cache.SizeLimit = config.GetValue("SuperHero:CacheSizeLimit", SuperHeroOptions.DefaultCacheSizeLimit));
		// The request URL holds the SuperHero API token, so HttpClient's own request logging is removed
		// (it would log the URL at Information). SuperHeroClient logs the path only.
		services
			.AddHttpClient<SuperHeroClient>((provider, client) =>
				client.Timeout = provider.GetRequiredService<IOptions<SuperHeroOptions>>().Value.Timeout)
			.RemoveAllLoggers();

		return services;
	}
}
