namespace Superheroes.Api.Auth;

public class JwtOptions
{
	public const string Issuer = "superheroes-api";
	public const string Audience = "superheroes";
	public const string TokenVersionClaim = "tv";

	/// <summary>HS256 key, at least 32 bytes. Comes from the Jwt__SigningKey environment variable.</summary>
	public string SigningKey { get; set; } = "";

	public TimeSpan Lifetime { get; set; } = TimeSpan.FromHours(1);
}
