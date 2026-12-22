import { TestBed } from '@angular/core/testing';
import { BattleService } from './battle.service';
import { UserSessionService } from './user-session.service';
import { AvailablePowerup } from '../interfaces';
import { PowerStat, PowerupTitle } from '../powerups.enums';
import { makeHero } from '../../../testing/heroes';
import { fakeApi, signIn, storeToken } from '../../../testing/fake-api';

describe('BattleService', () => {
	let battles: BattleService;
	let session: UserSessionService;
	let api: ReturnType<typeof fakeApi>;
	const mjolnir: AvailablePowerup = {
		title: PowerupTitle.Power,
		powerName: PowerStat.Power,
		addPowerfull: 10,
		quantity: 1
	};

	beforeEach(async () => {
		localStorage.clear();
		sessionStorage.clear();
		api = fakeApi({ favourites: [makeHero(1, 'Batman')], selectedHeroId: '1' });
		TestBed.configureTestingModule({ providers: api.providers });
		battles = TestBed.inject(BattleService);
		session = TestBed.inject(UserSessionService);
		await signIn();
	});

	it('a fight changes the history, the power-ups and the XP as the server says', async () => {
		api.state.powerups = [{ ...mjolnir, quantity: 2 }];
		storeToken(3600_000, 'new-sign-in');
		await session.ensureLoaded();
		const flash = { powerName: PowerStat.Speed, title: PowerupTitle.Speed };
		api.next = { outcome: 'win', rewards: [{ powerName: PowerStat.Power, title: PowerupTitle.Power }, flash, flash] };

		const battle = await battles.start();
		const result = await battles.fight(battle.id, '1', { power: 2 });

		expect(result.battle.win).toBe(true);
		expect(session.progress()?.xp).toBe(0);
		battles.showHeldFight();
		expect(session.battles().map(fight => fight.opponentName)).toEqual(['Joker']);
		expect(session.powerups().map(powerup => [powerup.powerName, powerup.quantity])).toEqual([
			['power', 1],
			['speed', 2]
		]);
		expect(session.progress()).toEqual({ level: 1, xp: 30, nextLevelXp: 100 });
	});

	it('a failed fight loads the stored state again', async () => {
		const battle = await battles.start();
		api.state.xp = 40;
		api.failNext = true;

		await expect(battles.fight(battle.id, '1', {})).rejects.toMatchObject({ status: 500 });
		expect(session.progress()?.xp).toBe(40);
		expect(session.battles()).toEqual([]);
	});

	it('does not show a held fight to another user', async () => {
		const battle = await battles.start();
		await battles.fight(battle.id, '1', {});
		storeToken(3600_000, 'someone-else');
		api.state.battles = [];
		await session.ensureLoaded();
		battles.showHeldFight();

		expect(session.battles()).toEqual([]);
	});
});
