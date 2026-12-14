using System.Security.Claims;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Superheroes.Api.Data;

namespace Superheroes.Api.Auth;

public record TokenResponse(string Token, DateTimeOffset ExpiresAt);

public class TokenService(IOptions<JwtOptions> options, TimeProvider time)
{
	public static SymmetricSecurityKey CreateKey(string signingKey) => new(Encoding.UTF8.GetBytes(signingKey));

	public TokenResponse Create(User user)
	{
		var now = time.GetUtcNow();
		var expiresAt = now.Add(options.Value.Lifetime);
		var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
		{
			Issuer = JwtOptions.Issuer,
			Audience = JwtOptions.Audience,
			Subject = new ClaimsIdentity(
			[
				new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
				new Claim(JwtRegisteredClaimNames.Email, user.Email),
				new Claim(JwtOptions.TokenVersionClaim, user.TokenVersion.ToString())
			]),
			IssuedAt = now.UtcDateTime,
			NotBefore = now.UtcDateTime,
			Expires = expiresAt.UtcDateTime,
			SigningCredentials = new SigningCredentials(CreateKey(options.Value.SigningKey), SecurityAlgorithms.HmacSha256)
		});

		return new TokenResponse(token, expiresAt);
	}
}

public static class ClaimsPrincipalExtensions
{
	public static int UserId(this ClaimsPrincipal principal) => int.Parse(principal.FindFirstValue(JwtRegisteredClaimNames.Sub)!);
}
