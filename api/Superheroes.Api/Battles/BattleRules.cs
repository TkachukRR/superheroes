namespace Superheroes.Api.Battles;

public enum BattleOutcome
{
	Loss,
	Draw,
	Win
}

/// <summary>The rules of the game, agreed with the owner before stage 4 (docs/roadmap.md).</summary>
public static class BattleRules
{
	/// <summary>Each side gets a random bonus from 0 to this, on top of its power stats.</summary>
	public const int MaxRandomBonus = 100;

	/// <summary>A win gives from 0 to this many random power-ups.</summary>
	public const int MaxRewards = 3;

	public static BattleOutcome Resolve(int heroTotal, int opponentTotal) =>
		heroTotal > opponentTotal ? BattleOutcome.Win
		: heroTotal < opponentTotal ? BattleOutcome.Loss
		: BattleOutcome.Draw;

	public static int XpFor(BattleOutcome outcome) => outcome switch
	{
		BattleOutcome.Win => 30,
		BattleOutcome.Draw => 15,
		_ => 10
	};

	/// <summary>XP a level starts at: 0, 100, 300, 600, 1000, … (each level needs 100 XP more than the one before).</summary>
	public static int XpToReach(int level) => 50 * level * (level - 1);

	public static int LevelFor(int xp)
	{
		var level = 1;
		while (xp >= XpToReach(level + 1))
		{
			level++;
		}

		return level;
	}
}
