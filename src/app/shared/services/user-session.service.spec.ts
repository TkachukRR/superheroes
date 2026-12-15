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

	it('stacks the same power-up, adds a new one and spends them', async () => {
		await session.addPowerup(mjolnir);
		await session.addPowerup(mjolnir);
		await session.addPowerup({ ...mjolnir, title: PowerupsTitles.Speed, powerName: PowerupsNames.Speed });
		expect(session.getPowerups().map(powerup => [powerup.powerName, powerup.quantity])).toEqual([
			['power', 2],
			['speed', 1]
		]);
		expect(api.state.powerups).toEqual(session.getPowerups());

		await session.usePowerup('power');
		await session.usePowerup('power');
		expect(session.getPowerups().map(powerup => powerup.powerName)).toEqual(['speed']);
		expect(api.state.powerups.map(powerup => powerup.powerName)).toEqual(['speed']);
	});

	it('saves a battle, newest first', async () => {
		await session.addBattle(makeHero(1, 'Batman'), 'Joker', true);
		await session.addBattle(makeHero(1, 'Batman'), 'Bane', false);

		expect(session.getBattles().map(battle => [battle.opponentName, battle.win])).toEqual([
			['Bane', false],
			['Joker', true]
		]);
		expect(api.state.battles.map(battle => battle.opponentName)).toEqual(['Bane', 'Joker']);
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
		const slowReward = new Subject<void>();
		const slowBattle = new Subject<void>();
		api.hold = slowReward;
		const reward = session.addPowerup(mjolnir);
		api.hold = slowBattle;
		const battle = session.addBattle(makeHero(1, 'Batman'), 'Joker', true);
		api.hold = null;
		// The reward is refused while the battle is still on its way; the battle is stored later.
		api.failNext = true;
		slowReward.next();
		await new Promise(resolve => setTimeout(resolve));
		slowBattle.next();

		expect(await reward).toBe(false);
		expect(await battle).toBe(true);
		expect(session.getBattles().map(fight => fight.opponentName)).toEqual(['Joker']);
		expect(session.getPowerups()).toEqual([]);
	});

	it('resolves to false when the API refuses a change', async () => {
		api.failNext = true;
		expect(await session.usePowerup('power')).toBe(false);
		expect(await session.addBattle(makeHero(1, 'Batman'), 'Joker', true)).toBe(true);
	});

	it('removes the old browser-only user store with its plain-text passwords', () => {
		localStorage.setItem('registeredUsers', JSON.stringify([{ id: 1, email: '111', password: '111' }]));
		localStorage.setItem('session', '{"userId":1}');
		localStorage.setItem('unrelated', 'kept');
		forgetLegacyUserStore();

		expect(Object.keys(localStorage)).toEqual(['unrelated']);
	});
});
