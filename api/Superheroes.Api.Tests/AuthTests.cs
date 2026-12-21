using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Superheroes.Api.Auth;
using Superheroes.Api.Data;

namespace Superheroes.Api.Tests;

[Collection(ApiCollection.Name)]
public class AuthTests(PostgresFixture postgres) : IAsyncLifetime
{
	private readonly ApiFactory factory = new(postgres);

	public ValueTask InitializeAsync() => ValueTask.CompletedTask;

	public ValueTask DisposeAsync() => factory.DisposeAsync();

	[Fact]
	public async Task Register_then_login_returns_a_token_that_opens_me()
	{
		var client = factory.CreateClient();
		var email = ApiFactory.NewEmail();

		var register = await client.PostAsJsonAsync("/api/auth/register", new { email, password = "password123", name = "Roman" });
		Assert.Equal(HttpStatusCode.Created, register.StatusCode);

		var login = await client.PostAsJsonAsync("/api/auth/login", new { email = email.ToUpperInvariant(), password = "password123" });
		Assert.Equal(HttpStatusCode.OK, login.StatusCode);
		var token = await login.Content.ReadFromJsonAsync<TokenResponse>();

		client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token!.Token);
		var me = await client.GetFromJsonAsync<Me.MeResponse>("/api/me");
		Assert.Equal(email, me!.Email);
		Assert.Equal("Roman", me.Name);
	}

	[Fact]
	public async Task Me_without_a_token_is_401()
	{
		var response = await factory.CreateClient().GetAsync("/api/me");

		Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
	}

	[Fact]
	public async Task Logout_revokes_the_token()
	{
		var client = await factory.CreateSignedInClientAsync();

		Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync("/api/auth/logout", null)).StatusCode);

		Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/me")).StatusCode);
	}

	[Fact]
	public async Task The_same_email_cannot_register_twice()
	{
		var client = factory.CreateClient();
		var email = ApiFactory.NewEmail();
		await client.PostAsJsonAsync("/api/auth/register", new { email, password = "password123" });

		var second = await client.PostAsJsonAsync("/api/auth/register", new { email = email.ToUpperInvariant(), password = "password123" });

		Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
	}

	[Theory]
	[InlineData("not-an-email", "password123")]
	[InlineData("user@gmail", "password123")]
	[InlineData("user@gmail.com", "short")]
	public async Task Invalid_registration_is_400(string email, string password)
	{
		var response = await factory.CreateClient().PostAsJsonAsync("/api/auth/register", new { email, password });

		Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
	}

	[Fact]
	public async Task A_common_address_like_gmail_can_register()
	{
		var email = $"user.{Guid.NewGuid():N}@gmail.com";

		var response = await factory.CreateClient().PostAsJsonAsync("/api/auth/register", new { email, password = "password123" });

		Assert.Equal(HttpStatusCode.Created, response.StatusCode);
	}

	[Fact]
	public async Task Wrong_password_is_401()
	{
		var client = factory.CreateClient();
		var email = ApiFactory.NewEmail();
		await client.PostAsJsonAsync("/api/auth/register", new { email, password = "password123" });

		var login = await client.PostAsJsonAsync("/api/auth/login", new { email, password = "wrong-password" });

		Assert.Equal(HttpStatusCode.Unauthorized, login.StatusCode);
	}

	[Fact]
	public async Task A_password_longer_than_allowed_is_rejected_without_checking()
	{
		var response = await factory.CreateClient().PostAsJsonAsync("/api/auth/login", new { email = ApiFactory.NewEmail(), password = new string('x', 129) });

		Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
	}

	[Fact]
	public async Task Passwords_are_stored_as_hashes()
	{
		var email = ApiFactory.NewEmail();
		await factory.CreateClient().PostAsJsonAsync("/api/auth/register", new { email, password = "password123" });

		using var scope = factory.Services.CreateScope();
		var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
		var user = await db.Users.SingleAsync(u => u.Email == email);
		Assert.DoesNotContain("password123", user.PasswordHash);
		var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<User>>();
		Assert.NotEqual(PasswordVerificationResult.Failed, hasher.VerifyHashedPassword(user, user.PasswordHash, "password123"));
	}

	[Fact]
	public async Task Demo_signs_in_to_the_shared_demo_account_which_has_no_password_login()
	{
		var client = factory.CreateClient();

		var demo = await client.PostAsync("/api/auth/demo", null);
		Assert.Equal(HttpStatusCode.OK, demo.StatusCode);
		var token = await demo.Content.ReadFromJsonAsync<TokenResponse>();
		client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token!.Token);
		Assert.Equal(DemoUser.Email, (await client.GetFromJsonAsync<Me.MeResponse>("/api/me"))!.Email);

		var login = await factory.CreateClient().PostAsJsonAsync("/api/auth/login", new { email = DemoUser.Email, password = "!" });
		Assert.Equal(HttpStatusCode.Unauthorized, login.StatusCode);
	}

	[Fact]
	public async Task A_restart_resets_the_demo_data_but_keeps_demo_visitors_signed_in()
	{
		var client = factory.CreateClient();
		var token = await (await client.PostAsync("/api/auth/demo", null)).Content.ReadFromJsonAsync<TokenResponse>();
		client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token!.Token);
		using var scope = factory.Services.CreateScope();
		var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
		await db.Users.Where(u => u.Email == DemoUser.Email).ExecuteUpdateAsync(s => s.SetProperty(u => u.Xp, 30));

		await DemoUser.ResetAsync(db, TimeProvider.System);

		Assert.Equal(0, (await client.GetFromJsonAsync<Me.MeResponse>("/api/me"))!.Xp);
	}

	[Fact]
	public async Task Logout_from_the_shared_demo_account_does_not_sign_out_other_visitors()
	{
		async Task<HttpClient> DemoClient()
		{
			var client = factory.CreateClient();
			var token = await (await client.PostAsync("/api/auth/demo", null)).Content.ReadFromJsonAsync<TokenResponse>();
			client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token!.Token);

			return client;
		}
		var first = await DemoClient();
		var second = await DemoClient();

		Assert.Equal(HttpStatusCode.NoContent, (await first.PostAsync("/api/auth/logout", null)).StatusCode);

		Assert.Equal(HttpStatusCode.OK, (await second.GetAsync("/api/me")).StatusCode);
	}

	[Fact]
	public async Task A_token_signed_with_another_key_is_401()
	{
		var client = factory.CreateClient();
		// A well-formed token with the right claims but a signature that was not made with the server's key.
		static string Part(string json) => Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(json)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
		var forged = string.Join(
			'.',
			Part("""{"alg":"HS256","typ":"JWT"}"""),
			Part("""{"sub":"1","tv":"0","iss":"superheroes-api","aud":"superheroes"}"""),
			Part("not-the-signature"));
		client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", forged);

		Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/me")).StatusCode);
	}
}
