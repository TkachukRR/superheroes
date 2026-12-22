using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Superheroes.Api.Data;

namespace Superheroes.Api.Auth;

public static class JwtAuthentication
{
	private const int MinSigningKeyBytes = 32;

	public static IServiceCollection AddJwtAuthentication(this IServiceCollection services, IConfiguration config)
	{
		var section = config.GetSection("Jwt");
		var signingKey = (section.Get<JwtOptions>() ?? new JwtOptions()).SigningKey;
		if (Encoding.UTF8.GetByteCount(signingKey) < MinSigningKeyBytes)
		{
			throw new InvalidOperationException($"Set Jwt__SigningKey to a random value of at least {MinSigningKeyBytes} bytes.");
		}

		services.Configure<JwtOptions>(section);
		services.AddSingleton<TokenService>();
		services
			.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
			.AddJwtBearer(options =>
			{
				options.MapInboundClaims = false;
				options.TokenValidationParameters = new TokenValidationParameters
				{
					ValidIssuer = JwtOptions.Issuer,
					ValidAudience = JwtOptions.Audience,
					IssuerSigningKey = TokenService.CreateKey(signingKey),
					ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
					ClockSkew = TimeSpan.FromSeconds(30)
				};
				options.Events = new JwtBearerEvents { OnTokenValidated = RejectRevokedToken };
			});

		return services.AddAuthorization();
	}

	/// <summary>A token stops working after logout: its version must match the user's current one.</summary>
	private static async Task RejectRevokedToken(TokenValidatedContext context)
	{
		var sub = context.Principal?.FindFirst(JwtRegisteredClaimNames.Sub)?.Value;
		var version = context.Principal?.FindFirst(JwtOptions.TokenVersionClaim)?.Value;
		var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
		var valid = int.TryParse(sub, out var userId)
			&& int.TryParse(version, out var tokenVersion)
			&& await db.Users.AnyAsync(u => u.Id == userId && u.TokenVersion == tokenVersion);
		if (!valid)
		{
			context.Fail("The token was revoked.");
		}
	}
}
