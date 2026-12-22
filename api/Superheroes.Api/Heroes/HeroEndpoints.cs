namespace Superheroes.Api.Heroes;

public static class HeroEndpoints
{
	public const int MaxSearchLength = 50;
	public const string RateLimitPolicy = "heroes";

	public static void MapHeroEndpoints(this IEndpointRouteBuilder app)
	{
		var heroes = app.MapGroup("/api/heroes").WithTags("Heroes").RequireAuthorization().RequireRateLimiting(RateLimitPolicy);

		heroes.MapGet("/search/{name}", async (string name, SuperHeroClient client, CancellationToken ct) =>
		{
			name = name.Trim();
			if (name.Length is 0 or > MaxSearchLength)
			{
				return Results.ValidationProblem(new Dictionary<string, string[]> { ["name"] = [$"Search for 1–{MaxSearchLength} characters."] });
			}

			return await Forward(() => client.SearchAsync(name, ct));
		});

		heroes.MapGet("/{id:int}", async (int id, SuperHeroClient client, CancellationToken ct) =>
		{
			if (id is < 1 or > HeroId.Max)
			{
				return Results.ValidationProblem(new Dictionary<string, string[]> { ["id"] = [$"Hero ids are 1–{HeroId.Max}."] });
			}

			return await Forward(() => client.GetByIdAsync(id, ct));
		});
	}

	private static async Task<IResult> Forward(Func<Task<string>> call)
	{
		try
		{
			return Results.Text(await call(), "application/json");
		}
		catch (UpstreamUnavailableException e)
		{
			return Results.Problem(e.Message, statusCode: StatusCodes.Status502BadGateway);
		}
	}
}
