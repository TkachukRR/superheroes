using Superheroes.Api.Data;

namespace Superheroes.Api;

public static class HealthEndpoints
{
	public static void MapHealthEndpoints(this IEndpointRouteBuilder app)
	{
		var health = app.MapGroup("/health").WithTags("Health");

		// Liveness: the process is up. Used by Render's health check.
		health.MapGet("", () => Results.Ok(new { status = "ok" }));

		// Readiness: the database answers too. The front end calls it on start to wake both.
		health.MapGet("/ready", async (AppDbContext db, CancellationToken ct) =>
			await db.Database.CanConnectAsync(ct)
				? Results.Ok(new { status = "ok", database = "ok" })
				: Results.Problem("The database is not reachable.", statusCode: StatusCodes.Status503ServiceUnavailable));
	}
}
