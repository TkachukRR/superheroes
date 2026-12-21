using Microsoft.EntityFrameworkCore;

namespace Superheroes.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
	public DbSet<User> Users => Set<User>();
	public DbSet<FavouriteHero> FavouriteHeroes => Set<FavouriteHero>();
	public DbSet<Powerup> Powerups => Set<Powerup>();
	public DbSet<Battle> Battles => Set<Battle>();
	public DbSet<PendingBattle> PendingBattles => Set<PendingBattle>();

	protected override void OnModelCreating(ModelBuilder modelBuilder)
	{
		modelBuilder.Entity<User>(user =>
		{
			user.HasIndex(u => u.Email).IsUnique();
			user.Property(u => u.Email).HasMaxLength(254);
			user.Property(u => u.Name).HasMaxLength(50);
			user.Property(u => u.SelectedHeroId).HasMaxLength(10);
		});

		modelBuilder.Entity<FavouriteHero>(hero =>
		{
			hero.HasKey(h => new { h.UserId, h.HeroId });
			hero.Property(h => h.HeroId).HasMaxLength(10);
			hero.Property(h => h.Data).HasColumnType("jsonb");
			hero.HasOne<User>().WithMany(u => u.Favourites).HasForeignKey(h => h.UserId).OnDelete(DeleteBehavior.Cascade);
		});

		modelBuilder.Entity<Powerup>(powerup =>
		{
			powerup.HasKey(p => new { p.UserId, p.PowerName, p.Title });
			powerup.Property(p => p.PowerName).HasMaxLength(20);
			powerup.Property(p => p.Title).HasMaxLength(50);
			powerup.HasOne<User>().WithMany(u => u.Powerups).HasForeignKey(p => p.UserId).OnDelete(DeleteBehavior.Cascade);
		});

		modelBuilder.Entity<Battle>(battle =>
		{
			battle.HasIndex(b => new { b.UserId, b.FoughtAt });
			battle.Property(b => b.HeroId).HasMaxLength(10);
			battle.Property(b => b.HeroName).HasMaxLength(100);
			battle.Property(b => b.OpponentName).HasMaxLength(100);
			battle.Property(b => b.OpponentId).HasMaxLength(10);
			battle.HasOne<User>().WithMany(u => u.Battles).HasForeignKey(b => b.UserId).OnDelete(DeleteBehavior.Cascade);
		});

		modelBuilder.Entity<PendingBattle>(pending =>
		{
			pending.HasIndex(p => p.UserId).IsUnique();
			pending.Property(p => p.Opponent).HasColumnType("jsonb");
			pending.HasOne<User>().WithMany().HasForeignKey(p => p.UserId).OnDelete(DeleteBehavior.Cascade);
		});

		UseSnakeCaseNames(modelBuilder);
	}

	/// <summary>Postgres-style names (users, password_hash), so psql queries need no quotes.</summary>
	private static void UseSnakeCaseNames(ModelBuilder modelBuilder)
	{
		foreach (var entity in modelBuilder.Model.GetEntityTypes())
		{
			entity.SetTableName(ToSnakeCase(entity.GetTableName()!));
			foreach (var property in entity.GetProperties())
			{
				property.SetColumnName(ToSnakeCase(property.Name));
			}
			foreach (var key in entity.GetKeys())
			{
				key.SetName(ToSnakeCase(key.GetName()!));
			}
			foreach (var foreignKey in entity.GetForeignKeys())
			{
				foreignKey.SetConstraintName(ToSnakeCase(foreignKey.GetConstraintName()!));
			}
			foreach (var index in entity.GetIndexes())
			{
				index.SetDatabaseName(ToSnakeCase(index.GetDatabaseName()!));
			}
		}
	}

	private static string ToSnakeCase(string name) =>
		string.Concat(name.Select((c, i) => i > 0 && char.IsUpper(c) && !char.IsUpper(name[i - 1]) && name[i - 1] != '_' ? "_" + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));
}
