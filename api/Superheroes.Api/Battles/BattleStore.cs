using Microsoft.EntityFrameworkCore;
using Superheroes.Api.Data;

namespace Superheroes.Api.Battles;

/// <summary>
/// The database side of a battle. The methods that change data are not cancelled halfway:
/// a fight is stored completely or it did not happen.
/// </summary>
public static class BattleStore
{
	/// <summary>Only the newest battles are kept, so one account cannot grow the table without limit.</summary>
	public const int MaxBattlesPerUser = 100;

	public static Task<PendingBattle?> FindPending(this AppDbContext db, int userId, CancellationToken ct) =>
		db.PendingBattles.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == userId, ct);

	/// <summary>Two starts at the same moment: the first one wins and both get its opponent.</summary>
	public static Task AddPending(this AppDbContext db, int userId, string opponent, DateTimeOffset createdAt, CancellationToken ct) =>
		db.Database.ExecuteSqlAsync($"""
			INSERT INTO pending_battles (user_id, opponent, created_at)
			VALUES ({userId}, {opponent}::jsonb, {createdAt})
			ON CONFLICT (user_id) DO NOTHING
			""", ct);

	/// <summary>
	/// Removes the waiting battle and returns it; null when it is already fought.
	/// Deleting it is what makes it count once: a second request finds nothing.
	/// </summary>
	public static async Task<PendingBattle?> TakePending(this AppDbContext db, int battleId, int userId)
	{
		var deleted = await db.PendingBattles
			.FromSql($"DELETE FROM pending_battles WHERE id = {battleId} AND user_id = {userId} RETURNING *")
			.AsNoTracking()
			.ToListAsync(CancellationToken.None);

		return deleted.SingleOrDefault();
	}

	/// <summary>Returns the power stat the user has too few power-ups for, or null when all are spent.</summary>
	public static async Task<string?> SpendPowerups(this AppDbContext db, int userId, IReadOnlyDictionary<string, int> spends)
	{
		// Always in the same order, so two fights at the same moment cannot lock each other.
		foreach (var (powerName, count) in spends.OrderBy(spend => spend.Key, StringComparer.Ordinal))
		{
			var spent = await db.Powerups
				.Where(p => p.UserId == userId && p.PowerName == powerName && p.Quantity >= count)
				.ExecuteUpdateAsync(s => s.SetProperty(p => p.Quantity, p => p.Quantity - count), CancellationToken.None);
			if (spent == 0)
			{
				return powerName;
			}
		}
		await db.Powerups.Where(p => p.UserId == userId && p.Quantity <= 0).ExecuteDeleteAsync(CancellationToken.None);

		return null;
	}

	/// <summary>One atomic upsert, so two rewards at the same moment both count.</summary>
	public static Task GivePowerup(this AppDbContext db, int userId, string powerName, string title) =>
		db.Database.ExecuteSqlAsync($"""
			INSERT INTO powerups (user_id, power_name, title, add_powerfull, quantity)
			VALUES ({userId}, {powerName}, {title}, {PowerupCatalog.Bonus}, 1)
			ON CONFLICT (user_id, power_name, title) DO UPDATE SET quantity = powerups.quantity + 1
			""", CancellationToken.None);

	/// <summary>Stores a battle and drops the user's oldest ones over the limit.</summary>
	public static async Task SaveBattle(this AppDbContext db, Battle battle)
	{
		db.Battles.Add(battle);
		await db.SaveChangesAsync(CancellationToken.None);
		await db.Battles
			.Where(b => b.UserId == battle.UserId)
			.OrderByDescending(b => b.FoughtAt)
			.ThenByDescending(b => b.Id)
			.Skip(MaxBattlesPerUser)
			.ExecuteDeleteAsync(CancellationToken.None);
	}

	/// <summary>Adds the battle's XP and win to the user and returns the user's new XP.</summary>
	public static async Task<int> AddProgress(this AppDbContext db, Battle battle)
	{
		var user = db.Users.Where(u => u.Id == battle.UserId);
		await user.ExecuteUpdateAsync(
			s => s.SetProperty(u => u.Xp, u => u.Xp + battle.Xp).SetProperty(u => u.Wins, u => u.Wins + (battle.Win ? 1 : 0)),
			CancellationToken.None);

		return await user.Select(u => u.Xp).SingleAsync(CancellationToken.None);
	}
}
