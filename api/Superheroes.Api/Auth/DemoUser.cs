using Microsoft.EntityFrameworkCore;
using Superheroes.Api.Data;

namespace Superheroes.Api.Auth;

/// <summary>
/// The shared account behind the "Try the demo" button. It has no usable password
/// (only POST /api/auth/demo signs in to it) and its data is reset on every start.
/// The id stays the same, so a visitor's token still works after the host restarts the API.
/// </summary>
public static class DemoUser
{
	public const string Email = "demo@superheroes.invalid";
	public const string Name = "Demo hero";

	public static async Task ResetAsync(AppDbContext db, TimeProvider time)
	{
		var id = await db.Users.Where(u => u.Email == Email).Select(u => u.Id).SingleOrDefaultAsync();

		// In one transaction: the previous instance may still be serving the demo account during a deploy.
		await using var transaction = await db.Database.BeginTransactionAsync();
		await db.Users.Where(u => u.Email == Email).ExecuteDeleteAsync();
		db.Users.Add(new User { Id = id, Email = Email, Name = Name, PasswordHash = "!", CreatedAt = time.GetUtcNow() });
		await db.SaveChangesAsync();
		await transaction.CommitAsync();
	}
}
