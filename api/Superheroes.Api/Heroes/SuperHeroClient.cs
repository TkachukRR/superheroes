using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace Superheroes.Api.Heroes;

public class UpstreamUnavailableException(string message, Exception? inner = null) : Exception(message, inner);

/// <summary>
/// Calls the SuperHero API with the server-side token. Successful answers are cached,
/// so repeated searches do not reach the upstream API.
/// </summary>
public class SuperHeroClient(HttpClient http, IMemoryCache cache, IOptions<SuperHeroOptions> options, ILogger<SuperHeroClient> logger)
{
	public Task<string> SearchAsync(string name, CancellationToken ct) => GetAsync($"search/{Uri.EscapeDataString(name)}", ct);

	public Task<string> GetByIdAsync(int id, CancellationToken ct) => GetAsync(id.ToString(), ct);

	private async Task<string> GetAsync(string path, CancellationToken ct)
	{
		var cacheKey = "superhero:" + path.ToLowerInvariant();
		if (cache.TryGetValue(cacheKey, out string? cached))
		{
			logger.LogInformation("SuperHero API {Path}: served from cache", path);

			return cached!;
		}

		// The token is part of the URL, so the URL itself is never logged.
		logger.LogInformation("SuperHero API {Path}: upstream request", path);
		var url = $"{options.Value.BaseUrl.TrimEnd('/')}/api.php/{options.Value.Token}/{path}";
		string body;
		try
		{
			using var response = await http.GetAsync(url, ct);
			if (!response.IsSuccessStatusCode)
			{
				throw Fail(path, $"SuperHero API answered {(int)response.StatusCode}.");
			}
			body = await response.Content.ReadAsStringAsync(ct);
		}
		catch (HttpRequestException e)
		{
			throw Fail(path, "SuperHero API is not reachable.", e);
		}
		catch (TaskCanceledException e) when (!ct.IsCancellationRequested)
		{
			// HttpClient's own timeout, not the caller going away.
			throw Fail(path, "SuperHero API did not answer in time.", e);
		}

		// Only well-formed JSON objects reach the client; anything else is an upstream failure.
		bool success;
		try
		{
			using var json = JsonDocument.Parse(body);
			if (json.RootElement.ValueKind != JsonValueKind.Object)
			{
				throw Fail(path, "SuperHero API answered with something that is not a JSON object.");
			}
			// The API answers 200 with {"response":"error"} for unknown heroes and bad tokens; those are not cached.
			success = json.RootElement.TryGetProperty("response", out var response)
				&& response.ValueKind == JsonValueKind.String
				&& response.GetString() == "success";
		}
		catch (JsonException e)
		{
			throw Fail(path, "SuperHero API answered with invalid JSON.", e);
		}

		if (success)
		{
			// When the cache is full, new answers are simply not cached until old ones expire.
			cache.Set(cacheKey, body, new MemoryCacheEntryOptions
			{
				AbsoluteExpirationRelativeToNow = options.Value.CacheDuration,
				Size = body.Length
			});
		}

		return body;
	}

	/// <summary>Logs the failure with the path only (the URL holds the token) and returns the exception to throw.</summary>
	private UpstreamUnavailableException Fail(string path, string message, Exception? inner = null)
	{
		logger.LogWarning(inner, "SuperHero API {Path}: {Message}", path, message);

		return new UpstreamUnavailableException(message, inner);
	}
}
