using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Superheroes.Api.Auth;
using Superheroes.Api.Heroes;
using Testcontainers.PostgreSql;

namespace Superheroes.Api.Tests;

/// <summary>One real PostgreSQL container for the whole test run.</summary>
public sealed class PostgresFixture : IAsyncLifetime
{
	private readonly PostgreSqlContainer container = new PostgreSqlBuilder("postgres:17-alpine").Build();

	public string ConnectionString => container.GetConnectionString();

	public ValueTask InitializeAsync() => new(container.StartAsync());

	public ValueTask DisposeAsync() => container.DisposeAsync();
}

[CollectionDefinition(Name)]
public class ApiCollection : ICollectionFixture<PostgresFixture>
{
	public const string Name = "api";
}

/// <summary>The API with a real database and a fake SuperHero API.</summary>
public class ApiFactory(PostgresFixture postgres, int authPermitPerMinute = 1000, bool trustForwardedHeaders = false, int heroesPermitPerMinute = 1000)
	: WebApplicationFactory<Program>
{
	public FakeSuperHeroHandler SuperHero { get; } = new();

	protected override void ConfigureWebHost(IWebHostBuilder builder)
	{
		builder.UseSetting("ConnectionStrings:Default", postgres.ConnectionString);
		// A fresh random signing key for every test server.
		builder.UseSetting("Jwt:SigningKey", Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(48)));
		builder.UseSetting("SuperHero:Token", "test-token");
		builder.UseSetting("SuperHero:BaseUrl", "https://superhero.test");
		builder.UseSetting("RateLimit:AuthPermitPerMinute", authPermitPerMinute.ToString());
		builder.UseSetting("RateLimit:HeroesPermitPerMinute", heroesPermitPerMinute.ToString());
		builder.UseSetting("SuperHero:Timeout", "00:00:01");
		builder.UseSetting("Proxy:TrustForwardedHeaders", trustForwardedHeaders.ToString());
		builder.UseSetting("Cors:AllowedOrigins", "https://tkachukrr.github.io");
		builder.ConfigureServices(services =>
			services.AddHttpClient<SuperHeroClient>().ConfigurePrimaryHttpMessageHandler(() => SuperHero));
	}

	public async Task<HttpClient> CreateSignedInClientAsync()
	{
		var client = CreateClient();
		var response = await client.PostAsJsonAsync("/api/auth/register", new { email = NewEmail(), password = "password123" });
		Assert.Equal(HttpStatusCode.Created, response.StatusCode);
		var token = await response.Content.ReadFromJsonAsync<TokenResponse>();
		client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token!.Token);

		return client;
	}

	public static string NewEmail() => $"user-{Guid.NewGuid():N}@example.com";
}

/// <summary>Answers like the SuperHero API and counts the requests it gets.</summary>
public class FakeSuperHeroHandler : HttpMessageHandler
{
	public List<string> Requests { get; } = [];
	public HttpStatusCode StatusCode { get; set; } = HttpStatusCode.OK;
	public TimeSpan Delay { get; set; } = TimeSpan.Zero;

	protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
	{
		await Task.Delay(Delay, cancellationToken);
		var path = request.RequestUri!.AbsolutePath;
		lock (Requests)
		{
			Requests.Add(path);
		}
		var body = path.Contains("/search/nobody")
			? """{"response":"error","error":"character with given name not found"}"""
			: path.Contains("/search/")
				? """{"response":"success","results-for":"batman","results":[{"id":"70","name":"Batman"}]}"""
				: """{"response":"success","id":"70","name":"Batman"}""";

		return new HttpResponseMessage(StatusCode) { Content = new StringContent(body) };
	}
}
