using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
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
public class ApiFactory(PostgresFixture postgres, int authPermitPerMinute = 1000, string clientIpHeader = "", int heroesPermitPerMinute = 1000, long? cacheSizeLimit = null)
	: WebApplicationFactory<Program>
{
	public FakeSuperHeroHandler SuperHero { get; } = new();
	public LogCollector Logs { get; } = new();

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
		builder.UseSetting("Proxy:ClientIpHeader", clientIpHeader);
		if (cacheSizeLimit is not null)
		{
			builder.UseSetting("SuperHero:CacheSizeLimit", cacheSizeLimit.Value.ToString());
		}
		builder.UseSetting("Cors:AllowedOrigins", "https://tkachukrr.github.io");
		builder.ConfigureLogging(logging => logging.SetMinimumLevel(LogLevel.Trace).AddFilter("System.Net.Http.HttpClient", LogLevel.Trace).AddProvider(Logs));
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
	public string? Body { get; set; }

	protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
	{
		await Task.Delay(Delay, cancellationToken);
		var path = request.RequestUri!.AbsolutePath;
		lock (Requests)
		{
			Requests.Add(path);
		}
		var body = Body ?? (path.Contains("/search/nobody")
			? """{"response":"error","error":"character with given name not found"}"""
			: path.Contains("/search/")
				? """{"response":"success","results-for":"batman","results":[{"id":"70","name":"Batman"}]}"""
				: """{"response":"success","id":"70","name":"Batman"}""");

		return new HttpResponseMessage(StatusCode) { Content = new StringContent(body) };
	}
}

/// <summary>Keeps every log line the test server writes, at every level.</summary>
public class LogCollector : ILoggerProvider
{
	private readonly List<string> lines = [];

	public IReadOnlyList<string> Lines
	{
		get
		{
			lock (lines)
			{
				return [.. lines];
			}
		}
	}

	public ILogger CreateLogger(string categoryName) => new Logger(this, categoryName);

	public void Dispose()
	{
	}

	private sealed class Logger(LogCollector collector, string category) : ILogger
	{
		public IDisposable? BeginScope<TState>(TState state)
			where TState : notnull => null;

		public bool IsEnabled(LogLevel logLevel) => true;

		public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
		{
			lock (collector.lines)
			{
				collector.lines.Add($"{logLevel} {category}: {formatter(state, exception)}");
			}
		}
	}
}
