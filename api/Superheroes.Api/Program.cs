using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Superheroes.Api;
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

builder.Services.AddSingleton(TimeProvider.System);
// Rolls the battles. A service, so tests can replace it with known numbers.
builder.Services.AddSingleton(Random.Shared);
builder.Services.AddSingleton<IPasswordHasher<User>, PasswordHasher<User>>();
builder.Services.AddDbContext<AppDbContext>(options => options.UseNpgsql(connectionString));
builder.Services.AddJwtAuthentication(config);
builder.Services.AddSuperHeroClient(config);
builder.Services.AddApiRateLimits(config);
builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();

var allowedOrigins = (config["Cors:AllowedOrigins"] ?? "http://localhost:4200")
	.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy
	.WithOrigins(allowedOrigins)
	.WithHeaders("Authorization", "Content-Type")
	.WithMethods("GET", "POST", "PUT", "DELETE")));

// Behind Render every request comes from its proxy. Render (through Cloudflare) puts the visitor's
// IP into True-Client-IP and overwrites any value the client sent, while X-Forwarded-For keeps
// client-supplied entries and adds Cloudflare hops. So the API reads the client IP from the header
// named in Proxy:ClientIpHeader, and rate limits are per visitor. Off by default: without a proxy
// in front, a client could fake the header.
var clientIpHeader = config["Proxy:ClientIpHeader"];
var isBehindProxy = !string.IsNullOrWhiteSpace(clientIpHeader);
if (isBehindProxy)
{
	builder.Services.Configure<ForwardedHeadersOptions>(options =>
	{
		options.ForwardedHeaders = ForwardedHeaders.XForwardedFor;
		options.ForwardedForHeaderName = clientIpHeader!;
		options.ForwardLimit = 1;
		options.KnownIPNetworks.Clear();
		options.KnownProxies.Clear();
	});
}

var app = builder.Build();

if (string.IsNullOrWhiteSpace(app.Services.GetRequiredService<IOptions<SuperHeroOptions>>().Value.Token))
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

if (isBehindProxy)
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

app.MapHealthEndpoints();
app.MapAuthEndpoints();
app.MapMeEndpoints();
app.MapHeroEndpoints();
app.MapBattleEndpoints();

app.Run();

public partial class Program;
