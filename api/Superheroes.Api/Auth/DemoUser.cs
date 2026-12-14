using Microsoft.EntityFrameworkCore;
using Superheroes.Api.Data;

namespace Superheroes.Api.Auth;

/// <summary>
/// The shared account behind the "Try the demo" button. It has no usable password
/// (only POST /api/auth/demo signs in to it) and its data is reset on every start.
/// </summary>
public static class DemoUser
{
	public const string Email = "demo@superheroes.invalid";
	public const string Name = "Demo hero";

	public static async Task ResetAsync(AppDbContext db, TimeProvider time)
	{
		await db.Users.Where(u => u.Email == Email).ExecuteDeleteAsync();
		db.Users.Add(new User { Email = Email, Name = Name, PasswordHash = "!", CreatedAt = time.GetUtcNow() });
		await db.SaveChangesAsync();
	}
}
