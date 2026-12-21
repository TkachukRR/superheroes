using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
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
public class ApiFactory(PostgresFixture postgres, int authPermitPerMinute = 1000, string clientIpHeader = "", int heroesPermitPerMinute = 1000, int battlesPermitPerMinute = 1000, long? cacheSizeLimit = null)
	: WebApplicationFactory<Program>
{
	public FakeSuperHeroHandler SuperHero { get; } = new();
	public FakeRandom Random { get; } = new();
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
		builder.UseSetting("RateLimit:BattlesPermitPerMinute", battlesPermitPerMinute.ToString());
		builder.UseSetting("SuperHero:Timeout", "00:00:01");
		builder.UseSetting("Proxy:ClientIpHeader", clientIpHeader);
		if (cacheSizeLimit is not null)
		{
			builder.UseSetting("SuperHero:CacheSizeLimit", cacheSizeLimit.Value.ToString());
		}
		builder.UseSetting("Cors:AllowedOrigins", "https://tkachukrr.github.io");
		builder.ConfigureLogging(logging => logging.SetMinimumLevel(LogLevel.Trace).AddFilter("System.Net.Http.HttpClient", LogLevel.Trace).AddProvider(Logs));
		builder.ConfigureServices(services =>
		{
			services.AddHttpClient<SuperHeroClient>().ConfigurePrimaryHttpMessageHandler(() => SuperHero);
			services.AddSingleton<Random>(Random);
		});
	}

	public async Task<HttpClient> CreateSignedInClientAsync(string? name = null)
	{
		var client = CreateClient();
		var response = await client.PostAsJsonAsync("/api/auth/register", new { email = NewEmail(), password = "password123", name });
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

	/// <summary>Heroes by id; any other id answers with Batman without stats.</summary>
	public Dictionary<string, string> Heroes { get; } = [];

	/// <summary>Adds a hero whose six stats are all <paramref name="stat"/>.</summary>
	public void AddHero(string id, string name, string stat) =>
		Heroes[id] = JsonSerializer.Serialize(new
		{
			response = "success",
			id,
			name,
			powerstats = new { intelligence = stat, strength = stat, speed = stat, durability = stat, power = stat, combat = stat },
			image = new { url = $"https://example.com/{id}.jpg" }
		});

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
				: Heroes.GetValueOrDefault(path.Split('/').Last(), """{"response":"success","id":"70","name":"Batman"}"""));

		return new HttpResponseMessage(StatusCode) { Content = new StringContent(body) };
	}
}

/// <summary>Returns the queued numbers in order, then the lowest allowed one.</summary>
public class FakeRandom : Random
{
	private readonly Queue<int> next = new();

	public void Enqueue(params int[] numbers)
	{
		lock (next)
		{
			foreach (var number in numbers)
			{
				next.Enqueue(number);
			}
		}
	}

	public override int Next(int maxValue) => Next(0, maxValue);

	public override int Next(int minValue, int maxValue)
	{
		lock (next)
		{
			var number = next.TryDequeue(out var queued) ? queued : minValue;
			Assert.InRange(number, minValue, maxValue - 1);

			return number;
		}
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
