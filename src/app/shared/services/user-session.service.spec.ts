import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { UserSessionService, forgetLegacyUserStore } from './user-session.service';
import { AuthService } from './auth.service';
import { MessageService } from './message.service';
import { AvailablePowerup } from '../interfaces';
import { PowerupsNames, PowerupsTitles } from '../powersups.enums';
import { makeHero } from '../../../testing/heroes';
import { fakeApi, signIn, storeToken } from '../../../testing/fake-api';

describe('UserSessionService', () => {
	let session: UserSessionService;
	let api: ReturnType<typeof fakeApi>;
	const mjolnir: AvailablePowerup = {
		title: PowerupsTitles.Power,
		powerName: PowerupsNames.Power,
		addPowerfull: 10,
		quantity: 1
	};

	beforeEach(async () => {
		localStorage.clear();
		sessionStorage.clear();
		api = fakeApi({ favourites: [makeHero(1, 'Batman')], selectedHeroId: '1' });
		TestBed.configureTestingModule({ providers: api.providers });
		session = TestBed.inject(UserSessionService);
		await signIn();
	});

	it('loads the signed-in user from the API, not from localStorage', () => {
		expect(session.getFavourites().map(hero => hero.name)).toEqual(['Batman']);
		expect(session.getSelectedHero()).toBe('1');
		expect(localStorage.length).toBe(0);
	});

	it('loads once per sign-in and again for a new token', async () => {
		api.state.favourites = [];
		await session.ensureLoaded();
		expect(session.getFavourites().length).toBe(1);

		TestBed.inject(AuthService).clear();
		storeToken(3600_000, 'another-user');
		await session.ensureLoaded();
		expect(session.getFavourites()).toEqual([]);
	});

	it('adds a favourite, replaces the array and saves it', async () => {
		const before = session.getFavourites();
		await session.addToFavourites(makeHero(2, 'Superman'));

		expect(session.getFavourites()).not.toBe(before);
		expect(api.state.favourites.map(hero => hero.name)).toEqual(['Batman', 'Superman']);
	});

	it('removing the selected hero clears the selection', async () => {
		await session.removeFromFavourites('1');
		expect(session.getFavourites()).toEqual([]);
		expect(session.getSelectedHero()).toBeUndefined();
		expect(api.state.favourites).toEqual([]);
	});

	it('selecting a hero that is not a favourite adds it first', async () => {
		await session.selectHero(makeHero(2, 'Superman'));
		expect(session.getSelectedHero()).toBe('2');
		expect(api.state.selectedHeroId).toBe('2');
		expect(api.state.favourites.map(hero => hero.id)).toEqual(['1', '2']);
	});

	it('shows a new selection before the API answers, and puts the stored one back if the API refuses', async () => {
		const slow = new Subject<void>();
		api.hold = slow;
		const selecting = session.selectHero(makeHero(2, 'Superman'));
		api.hold = null;
		expect(session.getSelectedHero()).toBe('2');

		api.failNext = true;
		slow.next();
		expect(await selecting).toBe(false);
		expect(session.getSelectedHero()).toBe('1');
		expect(api.state.selectedHeroId).toBe('1');
	});

	it('a fight changes the history, the power-ups and the XP as the server says', async () => {
		api.state.powerups = [{ ...mjolnir, quantity: 2 }];
		storeToken(3600_000, 'new-sign-in');
		await session.ensureLoaded();
		const flash = { powerName: PowerupsNames.Speed, title: PowerupsTitles.Speed };
		api.next = { outcome: 'win', rewards: [{ powerName: PowerupsNames.Power, title: PowerupsTitles.Power }, flash, flash] };

		const battle = await session.startBattle();
		const result = await session.fight(battle.id, '1', { power: 2 });

		expect(result.battle.win).toBe(true);
		expect(session.getBattles().map(fight => fight.opponentName)).toEqual(['Joker']);
		expect(session.getPowerups().map(powerup => [powerup.powerName, powerup.quantity])).toEqual([
			['power', 1],
			['speed', 2]
		]);
		expect(session.progress()).toEqual({ level: 1, xp: 30, nextLevelXp: 100 });
	});

	it('a failed fight loads the stored state again', async () => {
		const battle = await session.startBattle();
		api.state.xp = 40;
		api.failNext = true;

		await expect(session.fight(battle.id, '1', {})).rejects.toMatchObject({ status: 500 });
		expect(session.progress()?.xp).toBe(40);
		expect(session.getBattles()).toEqual([]);
	});

	it('warns when the data cannot be loaded and tries again next time', async () => {
		const warning = vi.spyOn(TestBed.inject(MessageService), 'warning');
		storeToken(3600_000, 'new-sign-in');
		const original = api.state.favourites;
		Object.defineProperty(api.state, 'favourites', {
			configurable: true,
			get: () => {
				throw new Error('server down');
			}
		});
		await session.ensureLoaded();
		expect(warning).toHaveBeenCalledWith('Could not load your heroes. Try again in a minute.');

		Object.defineProperty(api.state, 'favourites', { configurable: true, writable: true, value: original });
		await session.ensureLoaded();
		expect(session.getFavourites().length).toBe(1);
	});

	it("never shows the previous user's data when loading another account fails", async () => {
		expect(session.getFavourites().length).toBe(1);
		Object.defineProperty(api.state, 'favourites', {
			configurable: true,
			get: () => {
				throw new Error('server down');
			}
		});
		storeToken(3600_000, 'someone-else');
		await session.ensureLoaded();

		expect(session.getFavourites()).toEqual([]);
		expect(session.getSelectedHero()).toBeUndefined();
	});

	it('drops a slow load of the previous account once another one is signed in', async () => {
		const warning = vi.spyOn(TestBed.inject(MessageService), 'warning');
		const slow = new Subject<void>();
		api.hold = slow;
		storeToken(3600_000, 'first-user');
		const first = session.ensureLoaded();

		api.hold = null;
		api.state.favourites = [makeHero(2, 'Superman')];
		storeToken(3600_000, 'second-user');
		await session.ensureLoaded();
		expect(session.getFavourites().map(hero => hero.name)).toEqual(['Superman']);

		// The first account's answer arrives late, with what the server had for it.
		api.state.favourites = [makeHero(1, 'Batman')];
		slow.next();
		await first;
		expect(session.getFavourites().map(hero => hero.name)).toEqual(['Superman']);
		expect(warning).not.toHaveBeenCalled();
	});

	it('reloads after a refused change only once the other pending changes are stored', async () => {
		const slowFirst = new Subject<void>();
		const slowSecond = new Subject<void>();
		api.hold = slowFirst;
		const first = session.addToFavourites(makeHero(2, 'Superman'));
		api.hold = slowSecond;
		const second = session.addToFavourites(makeHero(3, 'Hulk'));
		api.hold = null;
		// The first is refused while the second is still on its way; the second is stored later.
		api.failNext = true;
		slowFirst.next();
		await new Promise(resolve => setTimeout(resolve));
		slowSecond.next();

		expect(await first).toBe(false);
		expect(await second).toBe(true);
		expect(session.getFavourites().map(hero => hero.name)).toEqual(['Batman', 'Hulk']);
	});

	it('removes the old browser-only user store with its plain-text passwords', () => {
		localStorage.setItem('registeredUsers', JSON.stringify([{ id: 1, email: '111', password: '111' }]));
		localStorage.setItem('session', '{"userId":1}');
		localStorage.setItem('unrelated', 'kept');
		forgetLegacyUserStore();

		expect(Object.keys(localStorage)).toEqual(['unrelated']);
	});
});
