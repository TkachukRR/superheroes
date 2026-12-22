using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Superheroes.Api.Auth;
using Superheroes.Api.Battles;
using Superheroes.Api.Data;
using Superheroes.Api.Me;

namespace Superheroes.Api.Tests;

public class BattleRulesTests
{
	[Theory]
	[InlineData(0, 1)]
	[InlineData(99, 1)]
	[InlineData(100, 2)]
	[InlineData(299, 2)]
	[InlineData(300, 3)]
	[InlineData(600, 4)]
	[InlineData(999, 4)]
	[InlineData(1000, 5)]
	public void Levels_start_at_the_agreed_xp(int xp, int level) => Assert.Equal(level, BattleRules.LevelFor(xp));

	[Theory]
	[InlineData(301, 300, BattleOutcome.Win, 30)]
	[InlineData(300, 300, BattleOutcome.Draw, 15)]
	[InlineData(299, 300, BattleOutcome.Loss, 10)]
	public void The_higher_total_wins_and_each_outcome_has_its_xp(int hero, int opponent, BattleOutcome outcome, int xp)
	{
		Assert.Equal(outcome, BattleRules.Resolve(hero, opponent));
		Assert.Equal(xp, BattleRules.XpFor(outcome));
	}
}

[Collection(ApiCollection.Name)]
public class BattleTests : IAsyncLifetime
{
	private readonly PostgresFixture postgres;
	private readonly ApiFactory factory;

	public BattleTests(PostgresFixture postgres)
	{
		this.postgres = postgres;
		factory = new ApiFactory(postgres);
		factory.SuperHero.AddHero("70", "Batman", "50");
		factory.SuperHero.AddHero("370", "Joker", "50");
		factory.SuperHero.AddHero("60", "Bane", "60");
		factory.SuperHero.AddHero("5", "Unknown", "null");
	}

	public ValueTask InitializeAsync() => ValueTask.CompletedTask;

	public ValueTask DisposeAsync() => factory.DisposeAsync();

	private async Task<PendingBattleDto> Start(HttpClient client, int opponentId)
	{
		factory.Random.Enqueue(opponentId);
		var response = await client.PostAsync("/api/battles", null);
		Assert.Equal(HttpStatusCode.OK, response.StatusCode);

		return (await response.Content.ReadFromJsonAsync<PendingBattleDto>())!;
	}

	private static Task<HttpResponseMessage> Fight(HttpClient client, int id, object? powerups = null) =>
		client.PostAsJsonAsync($"/api/battles/{id}/fight", new { heroId = "70", powerups });

	/// <summary>One battle of Batman (300) against Joker (300); the rolls are the two bonuses and then the rewards.</summary>
	private async Task<FightResultDto> Play(HttpClient client, params int[] rolls)
	{
		var battle = await Start(client, 370);
		factory.Random.Enqueue(rolls);
		var response = await Fight(client, battle.Id);
		Assert.Equal(HttpStatusCode.OK, response.StatusCode);

		return (await response.Content.ReadFromJsonAsync<FightResultDto>())!;
	}

	private async Task GivePowerups(HttpClient client, int count)
	{
		var id = (await client.GetFromJsonAsync<MeResponse>("/api/me"))!.Id;
		using var scope = factory.Services.CreateScope();
		var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
		db.Powerups.Add(new Powerup { UserId = id, PowerName = "power", Title = "Mjolnir", AddPowerfull = 10, Quantity = count });
		await db.SaveChangesAsync();
	}

	private static async Task<int> PowerupCount(HttpClient client) =>
		(await client.GetFromJsonAsync<PowerupDto[]>("/api/me/powerups"))!.Sum(p => p.Quantity);

	[Fact]
	public async Task A_win_gives_xp_and_the_rewards_the_server_rolled()
	{
		var client = await factory.CreateSignedInClientAsync();

		// Bonuses 10 and 0, two rewards: the first and the fourth power-up of the catalog.
		var result = await Play(client, 10, 0, 2, 0, 3);

		Assert.True(result.Battle.Win);
		Assert.Equal((310, 300), (result.HeroTotal, result.OpponentTotal));
		Assert.Equal((30, 1, 100), (result.Xp, result.Level, result.NextLevelXp));
		Assert.Equal(["Ironman nano armor", "Mjolnir"], result.Rewards.Select(r => r.Title));
		Assert.Equal(["combat", "power"], (await client.GetFromJsonAsync<PowerupDto[]>("/api/me/powerups"))!.Select(p => p.PowerName));

		var stored = Assert.Single((await client.GetFromJsonAsync<BattleDto[]>("/api/me/battles"))!);
		Assert.Equal(("70", "Batman", "370", "Joker", 30), (stored.HeroId, stored.HeroName, stored.OpponentId, stored.OpponentName, stored.Xp));
	}

	[Fact]
	public async Task A_draw_and_a_loss_give_less_xp_and_no_rewards()
	{
		var client = await factory.CreateSignedInClientAsync();

		var draw = await Play(client, 7, 7);
		var loss = await Play(client, 0, 1);

		Assert.True(draw.Battle.Draw);
		Assert.False(draw.Battle.Win);
		Assert.Equal((15, 25), (draw.Xp, loss.Xp));
		Assert.False(loss.Battle.Win || loss.Battle.Draw);
		Assert.Empty(draw.Rewards.Concat(loss.Rewards));
	}

	[Fact]
	public async Task Xp_adds_up_to_levels_and_stays_in_the_profile()
	{
		var client = await factory.CreateSignedInClientAsync();

		for (var i = 0; i < 4; i++)
		{
			await Play(client, 1, 0);
		}

		var me = await client.GetFromJsonAsync<MeResponse>("/api/me");
		Assert.Equal((120, 4, 2, 300), (me!.Xp, me.Wins, me.Level, me.NextLevelXp));
	}

	[Fact]
	public async Task The_opponent_stays_until_it_is_fought()
	{
		var client = await factory.CreateSignedInClientAsync();

		var first = await Start(client, 60);
		var again = (await (await client.PostAsync("/api/battles", null)).Content.ReadFromJsonAsync<PendingBattleDto>())!;

		Assert.Equal(first.Id, again.Id);
		Assert.Equal("Bane", again.Opponent!["name"]!.GetValue<string>());
		Assert.Equal("60", again.Opponent["powerstats"]!["combat"]!.GetValue<string>());
	}

	[Fact]
	public async Task Starting_twice_at_the_same_moment_gives_one_battle()
	{
		var client = await factory.CreateSignedInClientAsync();
		factory.Random.Enqueue(60, 370, 60, 370);

		var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => client.PostAsync("/api/battles", null)));
		var battles = await Task.WhenAll(responses.Select(response => response.Content.ReadFromJsonAsync<PendingBattleDto>()));

		Assert.Single(battles.Select(battle => battle!.Id).Distinct());
	}

	[Fact]
	public async Task A_hero_without_stats_is_never_the_opponent()
	{
		var client = await factory.CreateSignedInClientAsync();
		factory.Random.Enqueue(5, 60);

		var battle = await (await client.PostAsync("/api/battles", null)).Content.ReadFromJsonAsync<PendingBattleDto>();

		Assert.Equal("Bane", battle!.Opponent!["name"]!.GetValue<string>());
	}

	[Fact]
	public async Task A_battle_counts_once_even_when_sent_twice_at_the_same_moment()
	{
		var client = await factory.CreateSignedInClientAsync();
		var battle = await Start(client, 370);

		var responses = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => Fight(client, battle.Id)));

		Assert.Equal(1, responses.Count(response => response.StatusCode == HttpStatusCode.OK));
		Assert.Equal(4, responses.Count(response => response.StatusCode == HttpStatusCode.Conflict));
		Assert.Single((await client.GetFromJsonAsync<BattleDto[]>("/api/me/battles"))!);
	}

	[Fact]
	public async Task Another_users_battle_cannot_be_fought()
	{
		var owner = await factory.CreateSignedInClientAsync();
		var other = await factory.CreateSignedInClientAsync();
		var battle = await Start(owner, 370);

		Assert.Equal(HttpStatusCode.Conflict, (await Fight(other, battle.Id)).StatusCode);
		Assert.Equal(HttpStatusCode.OK, (await Fight(owner, battle.Id)).StatusCode);
	}

	[Fact]
	public async Task Powerups_are_spent_and_add_to_the_total()
	{
		var client = await factory.CreateSignedInClientAsync();
		await GivePowerups(client, 3);
		var battle = await Start(client, 60);

		// 300 + 2 × 10 + 41 against 360 + 0.
		factory.Random.Enqueue(41, 0, 0);
		var result = await (await Fight(client, battle.Id, new { power = 2 })).Content.ReadFromJsonAsync<FightResultDto>();

		Assert.Equal(361, result!.HeroTotal);
		Assert.True(result.Battle.Win);
		Assert.Equal(1, await PowerupCount(client));
	}

	[Fact]
	public async Task More_powerups_than_the_user_has_change_nothing()
	{
		var client = await factory.CreateSignedInClientAsync();
		await GivePowerups(client, 1);
		var battle = await Start(client, 370);

		Assert.Equal(HttpStatusCode.BadRequest, (await Fight(client, battle.Id, new { power = 2 })).StatusCode);
		Assert.Equal(1, await PowerupCount(client));
		Assert.Equal(0, (await client.GetFromJsonAsync<MeResponse>("/api/me"))!.Xp);
		// The battle is still waiting.
		Assert.Equal(HttpStatusCode.OK, (await Fight(client, battle.Id, new { power = 1 })).StatusCode);
		Assert.Equal(0, await PowerupCount(client));
	}

	[Theory]
	[InlineData("""{"heroId":"0"}""")]
	[InlineData("""{"heroId":"abc"}""")]
	[InlineData("{}")]
	[InlineData("""{"heroId":"70","powerups":{"flying":1}}""")]
	[InlineData("""{"heroId":"70","powerups":{"power":0}}""")]
	[InlineData("""{"heroId":"70","powerups":{"power":-5}}""")]
	public async Task A_fight_with_a_bad_hero_or_powerup_is_400(string body)
	{
		var client = await factory.CreateSignedInClientAsync();
		var battle = await Start(client, 370);

		var response = await client.PostAsync($"/api/battles/{battle.Id}/fight", new StringContent(body, System.Text.Encoding.UTF8, "application/json"));

		Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
	}

	[Fact]
	public async Task Hero_stats_sent_by_the_client_do_not_count()
	{
		var client = await factory.CreateSignedInClientAsync();
		var battle = await Start(client, 60);
		await client.PostAsJsonAsync("/api/me/favourites", new { id = "70", name = "Batman", powerstats = new { combat = "9999" } });
		factory.Random.Enqueue(0, 0);

		var response = await client.PostAsJsonAsync($"/api/battles/{battle.Id}/fight", new { heroId = "70", win = true, powerstats = new { combat = "9999" } });
		var result = await response.Content.ReadFromJsonAsync<FightResultDto>();

		Assert.Equal(300, result!.HeroTotal);
		Assert.False(result.Battle.Win);
	}

	[Theory]
	[InlineData("/api/me/battles")]
	[InlineData("/api/me/powerups")]
	[InlineData("/api/me/powerups/use")]
	public async Task The_client_cannot_write_battles_or_powerups_itself(string path)
	{
		var client = await factory.CreateSignedInClientAsync();

		var response = await client.PostAsJsonAsync(path, new { heroId = "70", heroName = "Batman", opponentName = "Joker", win = true, powerName = "power", title = "Mjolnir", addPowerfull = 10 });

		Assert.Contains(response.StatusCode, new[] { HttpStatusCode.NotFound, HttpStatusCode.MethodNotAllowed });
		Assert.Equal(0, (await client.GetFromJsonAsync<MeResponse>("/api/me"))!.Xp);
		Assert.Equal(0, await PowerupCount(client));
	}

	[Fact]
	public async Task Equal_rewards_stack()
	{
		var client = await factory.CreateSignedInClientAsync();

		await Play(client, 10, 0, 3, 3, 3, 3);

		Assert.Equal(3, Assert.Single((await client.GetFromJsonAsync<PowerupDto[]>("/api/me/powerups"))!).Quantity);
	}

	[Fact]
	public async Task Battles_are_listed_newest_first_only_for_their_user_and_only_the_newest_are_kept()
	{
		var client = await factory.CreateSignedInClientAsync();
		var id = (await client.GetFromJsonAsync<MeResponse>("/api/me"))!.Id;
		using (var scope = factory.Services.CreateScope())
		{
			var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
			db.Battles.AddRange(Enumerable.Range(0, BattleStore.MaxBattlesPerUser).Select(i => new Battle
			{
				UserId = id,
				HeroId = "70",
				HeroName = "Batman",
				OpponentName = $"Villain {i}",
				FoughtAt = DateTimeOffset.UtcNow.AddDays(-1).AddSeconds(i)
			}));
			await db.SaveChangesAsync();
		}

		await Play(client, 1, 0);

		var battles = (await client.GetFromJsonAsync<BattleDto[]>("/api/me/battles"))!;
		Assert.Equal(BattleStore.MaxBattlesPerUser, battles.Length);
		Assert.Equal(["Joker", $"Villain {BattleStore.MaxBattlesPerUser - 1}"], battles.Take(2).Select(b => b.OpponentName));
		Assert.DoesNotContain(battles, b => b.OpponentName == "Villain 0");
		Assert.Empty((await (await factory.CreateSignedInClientAsync()).GetFromJsonAsync<BattleDto[]>("/api/me/battles"))!);
	}

	[Fact]
	public async Task When_the_superhero_api_is_down_the_battle_keeps_waiting()
	{
		var client = await factory.CreateSignedInClientAsync();
		factory.SuperHero.StatusCode = HttpStatusCode.InternalServerError;
		Assert.Equal(HttpStatusCode.BadGateway, (await client.PostAsync("/api/battles", null)).StatusCode);

		factory.SuperHero.StatusCode = HttpStatusCode.OK;
		var battle = await Start(client, 370);
		factory.SuperHero.StatusCode = HttpStatusCode.InternalServerError;
		Assert.Equal(HttpStatusCode.BadGateway, (await Fight(client, battle.Id)).StatusCode);

		factory.SuperHero.StatusCode = HttpStatusCode.OK;
		Assert.Equal(HttpStatusCode.OK, (await Fight(client, battle.Id)).StatusCode);
	}

	[Fact]
	public async Task Battles_need_a_token_and_are_rate_limited()
	{
		Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().PostAsync("/api/battles", null)).StatusCode);

		await using var limited = new ApiFactory(postgres, battlesPermitPerMinute: 1);
		var client = limited.CreateClient();
		Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/leaderboard")).StatusCode);
		Assert.Equal(HttpStatusCode.TooManyRequests, (await client.GetAsync("/api/leaderboard")).StatusCode);
	}

	[Fact]
	public async Task The_leaderboard_is_public_ordered_and_shows_no_emails_or_demo_account()
	{
		var named = await factory.CreateSignedInClientAsync("Robin");
		var unnamed = await factory.CreateSignedInClientAsync();
		await factory.CreateSignedInClientAsync("Never fought");
		await SetXp(named, 1_000_000, 7);
		await SetXp(unnamed, 1_000_030, 8);
		using (var scope = factory.Services.CreateScope())
		{
			var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
			await db.Users.Where(u => u.Email == DemoUser.Email).ExecuteUpdateAsync(s => s.SetProperty(u => u.Xp, 2_000_000));
		}

		var body = await factory.CreateClient().GetStringAsync("/api/leaderboard");
		var leaders = JsonSerializer.Deserialize<LeaderDto[]>(body, JsonSerializerOptions.Web)!;

		var unnamedId = (await unnamed.GetFromJsonAsync<MeResponse>("/api/me"))!.Id;
		Assert.Equal([$"Player {unnamedId}", "Robin"], leaders.Take(2).Select(leader => leader.Name));
		Assert.Equal((1_000_030, 8, BattleRules.LevelFor(1_000_030)), (leaders[0].Xp, leaders[0].Wins, leaders[0].Level));
		Assert.DoesNotContain("user-", body);
		Assert.DoesNotContain("@", body);
		Assert.DoesNotContain(DemoUser.Name, body);
		Assert.DoesNotContain("Never fought", body);

		// The database is shared by all tests: leave no giants behind.
		await SetXp(named, 0, 0);
		await SetXp(unnamed, 0, 0);
	}

	[Fact]
	public async Task The_leaderboard_has_ten_places()
	{
		for (var i = 0; i < BattleEndpoints.LeaderboardSize + 1; i++)
		{
			await SetXp(await factory.CreateSignedInClientAsync($"Hero {i}"), 500 + i, 1);
		}

		Assert.Equal(BattleEndpoints.LeaderboardSize, (await factory.CreateClient().GetFromJsonAsync<LeaderDto[]>("/api/leaderboard"))!.Length);
	}

	private async Task SetXp(HttpClient client, int xp, int wins)
	{
		var id = (await client.GetFromJsonAsync<MeResponse>("/api/me"))!.Id;
		using var scope = factory.Services.CreateScope();
		var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
		await db.Users.Where(u => u.Id == id).ExecuteUpdateAsync(s => s.SetProperty(u => u.Xp, xp).SetProperty(u => u.Wins, wins));
	}
}
