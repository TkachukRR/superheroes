using System.Globalization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Superheroes.Api.Auth;
using Superheroes.Api.Battles;
using Superheroes.Api.Heroes;

namespace Superheroes.Api;

/// <summary>Limits per client IP and minute; each group of endpoints has its own policy.</summary>
public static class RateLimiting
{
	public static IServiceCollection AddApiRateLimits(this IServiceCollection services, IConfiguration config) =>
		services.AddRateLimiter(options =>
		{
			options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
			options.OnRejected = WriteRejection;

			// Login, register and demo: a few attempts.
			options.AddPerMinutePolicy(AuthEndpoints.RateLimitPolicy, config.GetValue("RateLimit:AuthPermitPerMinute", 5));
			// Hero search and details: caps how fast one client can spend the server's SuperHero API quota.
			options.AddPerMinutePolicy(HeroEndpoints.RateLimitPolicy, config.GetValue("RateLimit:HeroesPermitPerMinute", 30));
			// Battles and the public leaderboard: enough for a quick player (two requests per battle), not for a script.
			options.AddPerMinutePolicy(BattleEndpoints.RateLimitPolicy, config.GetValue("RateLimit:BattlesPermitPerMinute", 60));
		});

	private static void AddPerMinutePolicy(this RateLimiterOptions options, string policy, int permits) =>
		options.AddPolicy(policy, context =>
			RateLimitPartition.GetFixedWindowLimiter(
				context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
				_ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = TimeSpan.FromMinutes(1) }));

	/// <summary>Tells the client when to try again, in the same ProblemDetails shape as the other errors.</summary>
	private static async ValueTask WriteRejection(OnRejectedContext context, CancellationToken ct)
	{
		var retryAfter = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var wait)
			? (int)Math.Ceiling(wait.TotalSeconds)
			: 60;
		context.HttpContext.Response.Headers.RetryAfter = retryAfter.ToString(CultureInfo.InvariantCulture);
		await Results.Problem($"Too many requests. Try again in {retryAfter} s.", statusCode: StatusCodes.Status429TooManyRequests)
			.ExecuteAsync(context.HttpContext);
	}
}
