using System.Net;
using System.Text.Json;

namespace Superheroes.Api.Tests;

[Collection(ApiCollection.Name)]
public class HeroesAndHealthTests(PostgresFixture postgres) : IAsyncLifetime
{
	private readonly ApiFactory factory = new(postgres);

	public ValueTask InitializeAsync() => ValueTask.CompletedTask;

	public ValueTask DisposeAsync() => factory.DisposeAsync();

	[Fact]
	public async Task Search_goes_upstream_with_the_server_token_once_then_comes_from_cache()
	{
		var client = await factory.CreateSignedInClientAsync();

		var first = await client.GetStringAsync("/api/heroes/search/batman");
		var second = await client.GetStringAsync("/api/heroes/search/Batman");

		Assert.Equal(first, second);
		Assert.Equal("success", JsonDocument.Parse(first).RootElement.GetProperty("response").GetString());
		Assert.Equal(["/api.php/test-token/search/batman"], factory.SuperHero.Requests);
	}

	[Fact]
	public async Task Not_found_answers_are_passed_through_and_not_cached()
	{
		var client = await factory.CreateSignedInClientAsync();

		await client.GetStringAsync("/api/heroes/search/nobody");
		var body = await client.GetStringAsync("/api/heroes/search/nobody");

		Assert.Equal("error", JsonDocument.Parse(body).RootElement.GetProperty("response").GetString());
		Assert.Equal(2, factory.SuperHero.Requests.Count);
	}

	[Fact]
	public async Task Hero_by_id_works_and_bad_ids_are_400()
	{
		var client = await factory.CreateSignedInClientAsync();

		Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/heroes/70")).StatusCode);
		Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/heroes/0")).StatusCode);
	}

	[Fact]
	public async Task An_upstream_failure_is_502()
	{
		var client = await factory.CreateSignedInClientAsync();
		factory.SuperHero.StatusCode = HttpStatusCode.InternalServerError;

		Assert.Equal(HttpStatusCode.BadGateway, (await client.GetAsync("/api/heroes/search/robin")).StatusCode);
	}

	[Fact]
	public async Task An_upstream_timeout_is_502()
	{
		var client = await factory.CreateSignedInClientAsync();
		factory.SuperHero.Delay = TimeSpan.FromSeconds(5);

		Assert.Equal(HttpStatusCode.BadGateway, (await client.GetAsync("/api/heroes/search/robin")).StatusCode);
	}

	[Fact]
	public async Task Answers_larger_than_the_cache_limit_are_not_cached()
	{
		await using var small = new ApiFactory(postgres, cacheSizeLimit: 10);
		var client = await small.CreateSignedInClientAsync();

		await client.GetStringAsync("/api/heroes/search/batman");
		await client.GetStringAsync("/api/heroes/search/batman");

		Assert.Equal(2, small.SuperHero.Requests.Count);
	}

	[Fact]
	public async Task Hero_requests_are_rate_limited()
	{
		await using var limited = new ApiFactory(postgres, heroesPermitPerMinute: 2);
		var client = await limited.CreateSignedInClientAsync();

		await client.GetAsync("/api/heroes/search/batman");
		await client.GetAsync("/api/heroes/search/batman");

		Assert.Equal(HttpStatusCode.TooManyRequests, (await client.GetAsync("/api/heroes/search/batman")).StatusCode);
	}

	[Theory]
	[InlineData("<html>Service unavailable</html>")]
	[InlineData("""{"response":"success","results":[""")]
	[InlineData("[1,2,3]")]
	public async Task An_upstream_answer_that_is_not_a_json_object_is_502_and_logged(string body)
	{
		var client = await factory.CreateSignedInClientAsync();
		factory.SuperHero.Body = body;

		Assert.Equal(HttpStatusCode.BadGateway, (await client.GetAsync("/api/heroes/search/robin")).StatusCode);
		Assert.Contains(factory.Logs.Lines, line => line.StartsWith("Warning") && line.Contains("search/robin"));
	}

	[Fact]
	public async Task The_api_token_never_appears_in_the_logs_even_at_trace_level()
	{
		var client = await factory.CreateSignedInClientAsync();

		await client.GetAsync("/api/heroes/search/batman");
		await client.GetAsync("/api/heroes/70");
		factory.SuperHero.StatusCode = HttpStatusCode.InternalServerError;
		await client.GetAsync("/api/heroes/search/robin");

		Assert.NotEmpty(factory.Logs.Lines);
		Assert.DoesNotContain(factory.Logs.Lines, line => line.Contains("test-token"));
	}

	[Fact]
	public async Task Heroes_need_a_token()
	{
		Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().GetAsync("/api/heroes/search/batman")).StatusCode);
		Assert.Empty(factory.SuperHero.Requests);
	}

	[Theory]
	[InlineData("/health")]
	[InlineData("/health/ready")]
	public async Task Health_endpoints_are_public_and_ok(string path)
	{
		Assert.Equal(HttpStatusCode.OK, (await factory.CreateClient().GetAsync(path)).StatusCode);
	}

	[Theory]
	[InlineData("https://tkachukrr.github.io", true)]
	[InlineData("https://evil.example", false)]
	public async Task Cors_allows_only_the_configured_front_end(string origin, bool allowed)
	{
		var request = new HttpRequestMessage(HttpMethod.Options, "/api/auth/login");
		request.Headers.Add("Origin", origin);
		request.Headers.Add("Access-Control-Request-Method", "POST");
		request.Headers.Add("Access-Control-Request-Headers", "content-type");

		var response = await factory.CreateClient().SendAsync(request);

		Assert.Equal(allowed, response.Headers.Contains("Access-Control-Allow-Origin"));
	}
}
