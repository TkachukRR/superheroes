using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Superheroes.Api.Me;

namespace Superheroes.Api.Tests;

[Collection(ApiCollection.Name)]
public class MeTests(PostgresFixture postgres) : IAsyncLifetime
{
	private readonly ApiFactory factory = new(postgres);

	public ValueTask InitializeAsync() => ValueTask.CompletedTask;

	public ValueTask DisposeAsync() => factory.DisposeAsync();

	private static object Hero(string id, string name) =>
		new { id, name, powerstats = new { combat = "64", power = "47" }, image = new { url = $"https://example.com/{id}.jpg" } };

	[Fact]
	public async Task Favourites_are_saved_with_the_hero_data_and_can_be_removed()
	{
		var client = await factory.CreateSignedInClientAsync();

		Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync("/api/me/favourites", Hero("70", "Batman"))).StatusCode);
		Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync("/api/me/favourites", Hero("644", "Superman"))).StatusCode);
		Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync("/api/me/favourites", Hero("70", "Batman"))).StatusCode);

		var favourites = await client.GetFromJsonAsync<JsonElement[]>("/api/me/favourites");
		Assert.NotNull(favourites);
		Assert.Equal(["Batman", "Superman"], favourites.Select(h => h.GetProperty("name").GetString()));
		Assert.Equal("64", favourites[0].GetProperty("powerstats").GetProperty("combat").GetString());

		Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/me/favourites/70")).StatusCode);
		Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync("/api/me/favourites/70")).StatusCode);
		Assert.Single((await client.GetFromJsonAsync<JsonElement[]>("/api/me/favourites"))!);
	}

	[Theory]
	[InlineData("abc")]
	[InlineData("0")]
	[InlineData("-1")]
	public async Task A_hero_id_that_is_not_a_catalog_number_is_400(string id)
	{
		var client = await factory.CreateSignedInClientAsync();

		Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/me/favourites", Hero(id, "Fake"))).StatusCode);
	}

	[Fact]
	public async Task A_zero_padded_hero_id_is_the_same_hero()
	{
		var client = await factory.CreateSignedInClientAsync();

		Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync("/api/me/favourites", Hero("70", "Batman"))).StatusCode);
		Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync("/api/me/favourites", Hero("070", "Batman"))).StatusCode);
	}

	[Fact]
	public async Task Favourites_are_capped()
	{
		var client = await factory.CreateSignedInClientAsync();

		for (var id = 1; id <= MeEndpoints.MaxFavouritesPerUser; id++)
		{
			Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync("/api/me/favourites", Hero(id.ToString(), $"Hero {id}"))).StatusCode);
		}

		Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/me/favourites", Hero("999", "One too many"))).StatusCode);
	}

	[Fact]
	public async Task A_hero_over_the_size_limit_in_utf8_bytes_is_400()
	{
		var client = await factory.CreateSignedInClientAsync();
		// 6,000 three-byte characters: 18 KB in UTF-8 but only 6,000 UTF-16 chars.
		var hero = new { id = "70", name = "Batman", bio = new string('€', 6000) };

		Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/me/favourites", hero)).StatusCode);
	}

	[Fact]
	public async Task A_hero_without_id_or_name_is_400()
	{
		var client = await factory.CreateSignedInClientAsync();

		var response = await client.PostAsJsonAsync("/api/me/favourites", new { name = "No id" });

		Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
	}

	[Fact]
	public async Task Only_a_favourite_can_be_selected_and_removing_it_clears_the_selection()
	{
		var client = await factory.CreateSignedInClientAsync();

		Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync("/api/me/selected-hero", new { heroId = "70" })).StatusCode);

		await client.PostAsJsonAsync("/api/me/favourites", Hero("70", "Batman"));
		Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync("/api/me/selected-hero", new { heroId = "70" })).StatusCode);
		Assert.Equal("70", (await client.GetFromJsonAsync<MeResponse>("/api/me"))!.SelectedHeroId);

		await client.DeleteAsync("/api/me/favourites/70");
		Assert.Null((await client.GetFromJsonAsync<MeResponse>("/api/me"))!.SelectedHeroId);
	}

	[Fact]
	public async Task Powerups_stack_and_disappear_when_used_up()
	{
		var client = await factory.CreateSignedInClientAsync();
		var mjolnir = new { powerName = "power", title = "Mjolnir", addPowerfull = 10 };

		await client.PostAsJsonAsync("/api/me/powerups", mjolnir);
		var second = await (await client.PostAsJsonAsync("/api/me/powerups", mjolnir)).Content.ReadFromJsonAsync<PowerupDto>();
		Assert.Equal(2, second!.Quantity);

		await client.PostAsJsonAsync("/api/me/powerups/use", new { powerName = "power" });
		Assert.Equal(1, (await client.GetFromJsonAsync<PowerupDto[]>("/api/me/powerups"))!.Single().Quantity);

		await client.PostAsJsonAsync("/api/me/powerups/use", new { powerName = "power" });
		Assert.Empty((await client.GetFromJsonAsync<PowerupDto[]>("/api/me/powerups"))!);
		Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsJsonAsync("/api/me/powerups/use", new { powerName = "power" })).StatusCode);
	}

	[Fact]
	public async Task An_unknown_power_stat_is_400()
	{
		var client = await factory.CreateSignedInClientAsync();

		var response = await client.PostAsJsonAsync("/api/me/powerups", new { powerName = "flying", title = "Cape", addPowerfull = 10 });

		Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
	}

	[Theory]
	[InlineData("power", "Not Mjolnir", 10)]
	[InlineData("power", "Mjolnir", 99)]
	[InlineData("speed", "Mjolnir", 10)]
	public async Task Only_catalog_powerups_can_be_added(string powerName, string title, int addPowerfull)
	{
		var client = await factory.CreateSignedInClientAsync();

		var response = await client.PostAsJsonAsync("/api/me/powerups", new { powerName, title, addPowerfull });

		Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
		Assert.Empty((await client.GetFromJsonAsync<PowerupDto[]>("/api/me/powerups"))!);
	}

	[Fact]
	public async Task Concurrent_rewards_all_count_and_concurrent_spends_never_go_below_zero()
	{
		var client = await factory.CreateSignedInClientAsync();
		var mjolnir = new { powerName = "power", title = "Mjolnir", addPowerfull = 10 };

		var awards = await Task.WhenAll(Enumerable.Range(0, 10).Select(_ => client.PostAsJsonAsync("/api/me/powerups", mjolnir)));
		Assert.All(awards, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
		Assert.Equal(10, (await client.GetFromJsonAsync<PowerupDto[]>("/api/me/powerups"))!.Single().Quantity);

		var spends = await Task.WhenAll(Enumerable.Range(0, 12).Select(_ => client.PostAsJsonAsync("/api/me/powerups/use", new { powerName = "power" })));
		Assert.Equal(10, spends.Count(response => response.StatusCode == HttpStatusCode.OK));
		Assert.Equal(2, spends.Count(response => response.StatusCode == HttpStatusCode.NotFound));
		Assert.Empty((await client.GetFromJsonAsync<PowerupDto[]>("/api/me/powerups"))!);
	}

	[Fact]
	public async Task Adding_the_same_favourite_concurrently_gives_one_201_and_409s()
	{
		var client = await factory.CreateSignedInClientAsync();

		var responses = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => client.PostAsJsonAsync("/api/me/favourites", Hero("70", "Batman"))));

		Assert.Equal(1, responses.Count(response => response.StatusCode == HttpStatusCode.Created));
		Assert.Equal(4, responses.Count(response => response.StatusCode == HttpStatusCode.Conflict));
	}

	[Fact]
	public async Task A_battle_without_win_is_400()
	{
		var client = await factory.CreateSignedInClientAsync();

		var response = await client.PostAsJsonAsync("/api/me/battles", new { heroId = "70", heroName = "Batman", opponentName = "Joker" });

		Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
	}

	[Fact]
	public async Task Only_the_newest_battles_are_kept()
	{
		var client = await factory.CreateSignedInClientAsync();

		for (var i = 0; i < MeEndpoints.MaxBattlesPerUser + 3; i++)
		{
			await client.PostAsJsonAsync("/api/me/battles", new { heroId = "70", heroName = "Batman", opponentName = $"Villain {i}", win = true });
		}

		var battles = await client.GetFromJsonAsync<BattleDto[]>("/api/me/battles");
		Assert.NotNull(battles);
		Assert.Equal(MeEndpoints.MaxBattlesPerUser, battles.Length);
		Assert.Equal($"Villain {MeEndpoints.MaxBattlesPerUser + 2}", battles[0].OpponentName);
		Assert.DoesNotContain(battles, b => b.OpponentName == "Villain 0");
	}

	[Fact]
	public async Task Selecting_and_removing_a_hero_at_the_same_time_never_leaves_a_removed_hero_selected()
	{
		var client = await factory.CreateSignedInClientAsync();

		for (var i = 0; i < 10; i++)
		{
			await client.PostAsJsonAsync("/api/me/favourites", Hero("70", "Batman"));
			await Task.WhenAll(
				client.PutAsJsonAsync("/api/me/selected-hero", new { heroId = "70" }),
				client.DeleteAsync("/api/me/favourites/70"));

			Assert.Null((await client.GetFromJsonAsync<MeResponse>("/api/me"))!.SelectedHeroId);
		}
	}

	[Fact]
	public async Task Battles_are_listed_newest_first()
	{
		var client = await factory.CreateSignedInClientAsync();

		await client.PostAsJsonAsync("/api/me/battles", new { heroId = "70", heroName = "Batman", opponentName = "Joker", win = true });
		await client.PostAsJsonAsync("/api/me/battles", new { heroId = "70", heroName = "Batman", opponentName = "Bane", win = false });

		var battles = await client.GetFromJsonAsync<BattleDto[]>("/api/me/battles");
		Assert.NotNull(battles);
		Assert.Equal(["Bane", "Joker"], battles.Select(b => b.OpponentName));
		Assert.False(battles[0].Win);
	}

	[Fact]
	public async Task Users_do_not_see_each_others_data()
	{
		var first = await factory.CreateSignedInClientAsync();
		var second = await factory.CreateSignedInClientAsync();

		await first.PostAsJsonAsync("/api/me/favourites", Hero("70", "Batman"));
		await first.PostAsJsonAsync("/api/me/battles", new { heroId = "70", heroName = "Batman", opponentName = "Joker", win = true });

		Assert.Empty((await second.GetFromJsonAsync<JsonElement[]>("/api/me/favourites"))!);
		Assert.Empty((await second.GetFromJsonAsync<BattleDto[]>("/api/me/battles"))!);
		Assert.Equal(HttpStatusCode.NotFound, (await second.DeleteAsync("/api/me/favourites/70")).StatusCode);
	}
}
