using System.Net;
using System.Net.Http.Json;

namespace Superheroes.Api.Tests;

[Collection(ApiCollection.Name)]
public class RateLimitTests(PostgresFixture postgres)
{
	private static HttpRequestMessage Login(string? clientIp = null, string header = "True-Client-IP")
	{
		var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login")
		{
			Content = JsonContent.Create(new { email = "nobody@example.com", password = "password123" })
		};
		if (clientIp is not null)
		{
			request.Headers.Add(header, clientIp);
		}

		return request;
	}

	[Fact]
	public async Task The_request_after_the_limit_is_429()
	{
		await using var factory = new ApiFactory(postgres, authPermitPerMinute: 5);
		var client = factory.CreateClient();

		for (var i = 0; i < 5; i++)
		{
			Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(Login())).StatusCode);
		}

		Assert.Equal(HttpStatusCode.TooManyRequests, (await client.SendAsync(Login())).StatusCode);
	}

	[Fact]
	public async Task Behind_a_proxy_each_client_ip_has_its_own_budget()
	{
		await using var factory = new ApiFactory(postgres, authPermitPerMinute: 2, clientIpHeader: "True-Client-IP");
		var client = factory.CreateClient();

		await client.SendAsync(Login("203.0.113.1"));
		await client.SendAsync(Login("203.0.113.1"));
		Assert.Equal(HttpStatusCode.TooManyRequests, (await client.SendAsync(Login("203.0.113.1"))).StatusCode);

		Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(Login("203.0.113.2"))).StatusCode);
	}

	[Fact]
	public async Task The_429_answer_says_when_to_retry()
	{
		await using var factory = new ApiFactory(postgres, authPermitPerMinute: 1);
		var client = factory.CreateClient();

		await client.SendAsync(Login());
		var response = await client.SendAsync(Login());

		Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
		var retryAfter = response.Headers.RetryAfter?.Delta;
		Assert.NotNull(retryAfter);
		Assert.InRange(retryAfter.Value.TotalSeconds, 1, 60);
		Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
		var problem = await response.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
		Assert.Equal(429, problem.GetProperty("status").GetInt32());
	}

	[Fact]
	public async Task Behind_a_proxy_x_forwarded_for_is_not_trusted()
	{
		// On Render, X-Forwarded-For keeps whatever the client sent; only the configured header counts.
		await using var factory = new ApiFactory(postgres, authPermitPerMinute: 1, clientIpHeader: "True-Client-IP");
		var client = factory.CreateClient();

		await client.SendAsync(Login("203.0.113.1", "X-Forwarded-For"));

		Assert.Equal(HttpStatusCode.TooManyRequests, (await client.SendAsync(Login("203.0.113.2", "X-Forwarded-For"))).StatusCode);
	}

	[Fact]
	public async Task Without_a_trusted_proxy_the_forwarded_header_is_ignored()
	{
		await using var factory = new ApiFactory(postgres, authPermitPerMinute: 1);
		var client = factory.CreateClient();

		await client.SendAsync(Login("203.0.113.1"));

		Assert.Equal(HttpStatusCode.TooManyRequests, (await client.SendAsync(Login("203.0.113.2"))).StatusCode);
	}
}
