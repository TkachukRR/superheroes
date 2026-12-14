using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Superheroes.Api.Data;

namespace Superheroes.Api.Auth;

public record RegisterRequest(string? Email, string? Password, string? Name);
public record LoginRequest(string? Email, string? Password);

public static partial class AuthEndpoints
{
	public const string RateLimitPolicy = "auth";
	public const int MinPasswordLength = 8;
	public const int MaxPasswordLength = 128;
	public const int MaxNameLength = 50;

	// Ordinary email syntax: something@domain.tld, no spaces. Deliberately not the old demo validators.
	[GeneratedRegex(@"^[^@\s]+@[^@\s]+\.[^@\s]+$")]
	private static partial Regex EmailSyntax();

	public static void MapAuthEndpoints(this IEndpointRouteBuilder app)
	{
		var auth = app.MapGroup("/api/auth").WithTags("Auth");

		auth.MapPost("/register", Register).RequireRateLimiting(RateLimitPolicy);
		auth.MapPost("/login", Login).RequireRateLimiting(RateLimitPolicy);
		auth.MapPost("/demo", Demo).RequireRateLimiting(RateLimitPolicy);
		auth.MapPost("/logout", Logout).RequireAuthorization();
	}

	public static string NormalizeEmail(string email) => email.Trim().ToLowerInvariant();

	private static async Task<IResult> Register(
		RegisterRequest request,
		AppDbContext db,
		IPasswordHasher<User> hasher,
		TokenService tokens,
		TimeProvider time)
	{
		var errors = new Dictionary<string, string[]>();
		var email = NormalizeEmail(request.Email ?? "");
		if (email.Length is 0 or > 254 || !EmailSyntax().IsMatch(email))
		{
			errors["email"] = ["Enter a valid email address."];
		}
		var password = request.Password ?? "";
		if (password.Length is < MinPasswordLength or > MaxPasswordLength)
		{
			errors["password"] = [$"Password must be {MinPasswordLength}–{MaxPasswordLength} characters long."];
		}
		var name = (request.Name ?? "").Trim();
		if (name.Length == 0 && errors.Count == 0)
		{
			name = email[..email.IndexOf('@')];
		}
		if (name.Length > MaxNameLength)
		{
			errors["name"] = [$"Name must be at most {MaxNameLength} characters long."];
		}
		if (errors.Count > 0)
		{
			return Results.ValidationProblem(errors);
		}

		if (await db.Users.AnyAsync(u => u.Email == email))
		{
			return Results.Problem("This email is already registered.", statusCode: StatusCodes.Status409Conflict);
		}

		var user = new User { Email = email, Name = name, PasswordHash = "", CreatedAt = time.GetUtcNow() };
		user.PasswordHash = hasher.HashPassword(user, password);
		db.Users.Add(user);
		try
		{
			await db.SaveChangesAsync();
		}
		catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
		{
			// Two registrations with the same email at the same moment: the unique index wins.
			return Results.Problem("This email is already registered.", statusCode: StatusCodes.Status409Conflict);
		}

		return Results.Created("/api/me", tokens.Create(user));
	}

	private static async Task<IResult> Login(LoginRequest request, AppDbContext db, IPasswordHasher<User> hasher, TokenService tokens)
	{
		// A password longer than registration allows cannot match, so it is not hashed at all.
		if ((request.Password ?? "").Length > MaxPasswordLength)
		{
			return WrongCredentials();
		}

		var email = NormalizeEmail(request.Email ?? "");
		var user = await db.Users.SingleOrDefaultAsync(u => u.Email == email);
		if (user is null || user.Email == DemoUser.Email)
		{
			return WrongCredentials();
		}

		var result = hasher.VerifyHashedPassword(user, user.PasswordHash, request.Password ?? "");
		if (result == PasswordVerificationResult.Failed)
		{
			return WrongCredentials();
		}
		if (result == PasswordVerificationResult.SuccessRehashNeeded)
		{
			user.PasswordHash = hasher.HashPassword(user, request.Password!);
			await db.SaveChangesAsync();
		}

		return Results.Ok(tokens.Create(user));
	}

	private static async Task<IResult> Demo(AppDbContext db, TokenService tokens)
	{
		var user = await db.Users.SingleAsync(u => u.Email == DemoUser.Email);

		return Results.Ok(tokens.Create(user));
	}

	private static async Task<IResult> Logout(HttpContext context, AppDbContext db)
	{
		// The demo account is shared: revoking its tokens would sign out every visitor.
		// For it the client just drops its own token.
		var userId = context.User.UserId();
		await db.Users
			.Where(u => u.Id == userId && u.Email != DemoUser.Email)
			.ExecuteUpdateAsync(s => s.SetProperty(u => u.TokenVersion, u => u.TokenVersion + 1));

		return Results.NoContent();
	}

	private static IResult WrongCredentials() =>
		Results.Problem("Wrong email or password.", statusCode: StatusCodes.Status401Unauthorized);
}
