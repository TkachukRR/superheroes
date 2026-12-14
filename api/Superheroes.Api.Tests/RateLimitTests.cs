using System.Net;
using System.Net.Http.Json;

namespace Superheroes.Api.Tests;

[Collection(ApiCollection.Name)]
public class RateLimitTests(PostgresFixture postgres)
{
	private static HttpRequestMessage Login(string? forwardedFor = null)
	{
		var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login")
		{
			Content = JsonContent.Create(new { email = "nobody@example.com", password = "password123" })
		};
		if (forwardedFor is not null)
		{
			request.Headers.Add("X-Forwarded-For", forwardedFor);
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
		await using var factory = new ApiFactory(postgres, authPermitPerMinute: 2, trustForwardedHeaders: true);
		var client = factory.CreateClient();

		await client.SendAsync(Login("203.0.113.1"));
		await client.SendAsync(Login("203.0.113.1"));
		Assert.Equal(HttpStatusCode.TooManyRequests, (await client.SendAsync(Login("203.0.113.1"))).StatusCode);

		Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(Login("203.0.113.2"))).StatusCode);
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
