namespace Superheroes.Api.Battles;

public enum BattleOutcome
{
	Loss,
	Draw,
	Win
}

/// <summary>What the dice decided. Rewards are power stats from the catalogue; only a win has them.</summary>
public record FightOutcome(int HeroTotal, int OpponentTotal, BattleOutcome Outcome, IReadOnlyList<string> Rewards);

/// <summary>The rules of the game, agreed with the owner before stage 4 (docs/roadmap.md).</summary>
public static class BattleRules
{
	/// <summary>Each side gets a random bonus from 0 to this, on top of its power stats.</summary>
	public const int MaxRandomBonus = 100;

	/// <summary>A win gives from 0 to this many random power-ups.</summary>
	public const int MaxRewards = 3;

	/// <summary>Rolls a bonus for each side, compares the totals and rolls the rewards of a win.</summary>
	public static FightOutcome Fight(int heroPower, int opponentPower, Random random)
	{
		var heroTotal = heroPower + random.Next(MaxRandomBonus + 1);
		var opponentTotal = opponentPower + random.Next(MaxRandomBonus + 1);
		var outcome = Resolve(heroTotal, opponentTotal);

		return new FightOutcome(heroTotal, opponentTotal, outcome, outcome == BattleOutcome.Win ? RollRewards(random) : []);
	}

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

	private static List<string> RollRewards(Random random)
	{
		var rewards = new List<string>();
		for (var left = random.Next(MaxRewards + 1); left > 0; left--)
		{
			rewards.Add(PowerupCatalog.Titles.ElementAt(random.Next(PowerupCatalog.Titles.Count)).Key);
		}

		return rewards;
	}
}
