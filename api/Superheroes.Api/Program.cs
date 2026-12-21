using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Superheroes.Api.Auth;
using Superheroes.Api.Battles;
using Superheroes.Api.Data;
using Superheroes.Api.Heroes;
using Superheroes.Api.Me;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;

// The largest body the API takes is one hero (≤16 KB); anything far bigger is refused before parsing.
builder.WebHost.ConfigureKestrel(kestrel => kestrel.Limits.MaxRequestBodySize = 64 * 1024);

// Every secret comes from configuration (environment variables in Docker and on Render).
var connectionString = config.GetConnectionString("Default")
	?? throw new InvalidOperationException("Set ConnectionStrings__Default.");
var jwt = config.GetSection("Jwt").Get<JwtOptions>() ?? new JwtOptions();
if (System.Text.Encoding.UTF8.GetByteCount(jwt.SigningKey) < 32)
{
	throw new InvalidOperationException("Set Jwt__SigningKey to a random value of at least 32 bytes.");
}

builder.Services.AddSingleton(TimeProvider.System);
// Rolls the battles. A service, so tests can replace it with known numbers.
builder.Services.AddSingleton(Random.Shared);
builder.Services.AddDbContext<AppDbContext>(options => options.UseNpgsql(connectionString));
builder.Services.Configure<JwtOptions>(config.GetSection("Jwt"));
builder.Services.Configure<SuperHeroOptions>(config.GetSection("SuperHero"));
builder.Services.AddSingleton<IPasswordHasher<User>, PasswordHasher<User>>();
builder.Services.AddSingleton<TokenService>();
// The cache holds SuperHero API answers only. Each entry's size is its length in characters,
// so the limit keeps the cache well inside the 512 MB of a free Render instance.
builder.Services.AddMemoryCache(cache =>
	cache.SizeLimit = config.GetValue("SuperHero:CacheSizeLimit", SuperHeroOptions.DefaultCacheSizeLimit));
// The request URL holds the SuperHero API token, so HttpClient's own request logging is removed
// (it would log the URL at Information). SuperHeroClient logs the path only.
builder.Services
	.AddHttpClient<SuperHeroClient>((services, client) =>
		client.Timeout = services.GetRequiredService<Microsoft.Extensions.Options.IOptions<SuperHeroOptions>>().Value.Timeout)
	.RemoveAllLoggers();
builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();

builder.Services
	.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
	.AddJwtBearer(options =>
	{
		options.MapInboundClaims = false;
		options.TokenValidationParameters = new TokenValidationParameters
		{
			ValidIssuer = JwtOptions.Issuer,
			ValidAudience = JwtOptions.Audience,
			IssuerSigningKey = TokenService.CreateKey(jwt.SigningKey),
			ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
			ClockSkew = TimeSpan.FromSeconds(30)
		};
		// A token stops working after logout: its version must match the user's current one.
		options.Events = new JwtBearerEvents
		{
			OnTokenValidated = async context =>
			{
				var sub = context.Principal?.FindFirst(JwtRegisteredClaimNames.Sub)?.Value;
				var version = context.Principal?.FindFirst(JwtOptions.TokenVersionClaim)?.Value;
				var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
				var valid = int.TryParse(sub, out var userId)
					&& int.TryParse(version, out var tokenVersion)
					&& await db.Users.AnyAsync(u => u.Id == userId && u.TokenVersion == tokenVersion);
				if (!valid)
				{
					context.Fail("The token was revoked.");
				}
			}
		};
	});
builder.Services.AddAuthorization();

// Login, register and demo: a few attempts per minute per client IP.
var authPermitPerMinute = config.GetValue("RateLimit:AuthPermitPerMinute", 5);
// Hero search and details: caps how fast one client can spend the server's SuperHero API quota.
var heroesPermitPerMinute = config.GetValue("RateLimit:HeroesPermitPerMinute", 30);
// Battles and the public leaderboard: enough for a quick player (two requests per battle), not for a script.
var battlesPermitPerMinute = config.GetValue("RateLimit:BattlesPermitPerMinute", 60);
builder.Services.AddRateLimiter(options =>
{
	options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
	// Tell the client when to try again, in the same ProblemDetails shape as the other errors.
	options.OnRejected = async (context, ct) =>
	{
		var retryAfter = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var wait)
			? (int)Math.Ceiling(wait.TotalSeconds)
			: 60;
		context.HttpContext.Response.Headers.RetryAfter = retryAfter.ToString(System.Globalization.CultureInfo.InvariantCulture);
		await Results.Problem(
				$"Too many requests. Try again in {retryAfter} s.",
				statusCode: StatusCodes.Status429TooManyRequests)
			.ExecuteAsync(context.HttpContext);
	};
	options.AddPolicy(AuthEndpoints.RateLimitPolicy, context =>
		RateLimitPartition.GetFixedWindowLimiter(
			context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
			_ => new FixedWindowRateLimiterOptions { PermitLimit = authPermitPerMinute, Window = TimeSpan.FromMinutes(1) }));
	options.AddPolicy(HeroEndpoints.RateLimitPolicy, context =>
		RateLimitPartition.GetFixedWindowLimiter(
			context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
			_ => new FixedWindowRateLimiterOptions { PermitLimit = heroesPermitPerMinute, Window = TimeSpan.FromMinutes(1) }));
	options.AddPolicy(BattleEndpoints.RateLimitPolicy, context =>
		RateLimitPartition.GetFixedWindowLimiter(
			context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
			_ => new FixedWindowRateLimiterOptions { PermitLimit = battlesPermitPerMinute, Window = TimeSpan.FromMinutes(1) }));
});

var allowedOrigins = (config["Cors:AllowedOrigins"] ?? "http://localhost:4200")
	.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
builder.Services.AddCors(options =>
	options.AddDefaultPolicy(policy => policy.WithOrigins(allowedOrigins).WithHeaders("Authorization", "Content-Type").WithMethods("GET", "POST", "PUT", "DELETE")));

// Behind Render every request comes from its proxy. Render (through Cloudflare) puts the visitor's
// IP into True-Client-IP and overwrites any value the client sent, while X-Forwarded-For keeps
// client-supplied entries and adds Cloudflare hops. So the API reads the client IP from the header
// named in Proxy:ClientIpHeader, and rate limits are per visitor. Off by default: without a proxy
// in front, a client could fake the header.
var clientIpHeader = config["Proxy:ClientIpHeader"];
if (!string.IsNullOrWhiteSpace(clientIpHeader))
{
	builder.Services.Configure<ForwardedHeadersOptions>(options =>
	{
		options.ForwardedHeaders = ForwardedHeaders.XForwardedFor;
		options.ForwardedForHeaderName = clientIpHeader;
		options.ForwardLimit = 1;
		options.KnownIPNetworks.Clear();
		options.KnownProxies.Clear();
	});
}

var app = builder.Build();

if (string.IsNullOrWhiteSpace(app.Services.GetRequiredService<Microsoft.Extensions.Options.IOptions<SuperHeroOptions>>().Value.Token))
{
	app.Logger.LogWarning("SuperHero__Token is not set: /api/heroes will fail.");
}

using (var scope = app.Services.CreateScope())
{
	var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
	if (config.GetValue("Database:MigrateOnStartup", true))
	{
		await db.Database.MigrateAsync();
	}
	await DemoUser.ResetAsync(db, app.Services.GetRequiredService<TimeProvider>());
}

if (!string.IsNullOrWhiteSpace(clientIpHeader))
{
	app.UseForwardedHeaders();
}
app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

if (app.Environment.IsDevelopment())
{
	app.MapOpenApi();
}

// Liveness: the process is up. Used by Render's health check.
app.MapGet("/health", () => Results.Ok(new { status = "ok" })).WithTags("Health");

// Readiness: the database answers too. The front end calls it on start to wake both.
app.MapGet("/health/ready", async (AppDbContext db, CancellationToken ct) =>
	await db.Database.CanConnectAsync(ct)
		? Results.Ok(new { status = "ok", database = "ok" })
		: Results.Problem("The database is not reachable.", statusCode: StatusCodes.Status503ServiceUnavailable))
	.WithTags("Health");

app.MapAuthEndpoints();
app.MapMeEndpoints();
app.MapHeroEndpoints();
app.MapBattleEndpoints();

app.Run();

public partial class Program;
