import { TestBed } from '@angular/core/testing';
import { UserSessionService } from './user-session.service';
import { AvailablePowerup } from '../interfaces';
import { PowerupsNames, PowerupsTitles } from '../powersups.enums';
import { makeHero, makeUser, signIn } from '../../../testing/heroes';

describe('UserSessionService', () => {
	let session: UserSessionService;
	const mjolnir: AvailablePowerup = {
		title: PowerupsTitles.Power,
		powerName: PowerupsNames.Power,
		addPowerfull: 10,
		quantity: 1
	};

	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		signIn(makeUser({ favourites: [makeHero(1, 'Batman')], selectedHero: '1' }));
		session = TestBed.inject(UserSessionService);
	});

	it('restores the signed-in user from localStorage', () => {
		expect(session.getActiveUser().email).toBe('demo@example.com');
		expect(session.getFavourites().map(hero => hero.name)).toEqual(['Batman']);
		expect(session.getSelectedHero()).toBe('1');
	});

	it('adds a favourite with an empty fight history and replaces the array', () => {
		const before = session.getFavourites();
		session.addToFavourites({ ...makeHero(2, 'Superman'), fights: [{ date: 'x', opponentName: 'y', win: 'true' }] });

		expect(session.getFavourites()).not.toBe(before);
		expect(session.getFavourites().map(hero => hero.name)).toEqual(['Batman', 'Superman']);
		expect(session.getFavourites()[1].fights).toEqual([]);
	});

	it('removes a favourite by id', () => {
		session.removeFromFavourites('1');
		expect(session.getFavourites()).toEqual([]);
	});

	it('selects a hero', () => {
		session.setSelectedHero('2');
		expect(session.getSelectedHero()).toBe('2');
	});

	it('stacks the same power-up and adds a new one', () => {
		session.addPowerup(mjolnir);
		session.addPowerup(mjolnir);
		session.addPowerup({ ...mjolnir, title: PowerupsTitles.Speed, powerName: PowerupsNames.Speed });

		expect(session.getPowerups().map(powerup => [powerup.powerName, powerup.quantity])).toEqual([
			['power', 2],
			['speed', 1]
		]);
	});

	it('spends a power-up and drops it at zero', () => {
		session.addPowerup(mjolnir);
		session.addPowerup(mjolnir);

		session.usePowerup('power');
		expect(session.getPowerups()[0].quantity).toBe(1);

		session.usePowerup('power');
		expect(session.getPowerups()).toEqual([]);
	});

	it('adds a fight to the hero history', () => {
		session.addToFights('1', 'Joker', 'true');
		session.addToFights('1', 'Bane', 'false');

		expect(session.getFavourites()[0].fights?.map(fight => [fight.opponentName, fight.win])).toEqual([
			['Joker', 'true'],
			['Bane', 'false']
		]);
	});

	it('replaces the user on sign-in', () => {
		session.setActiveUser(makeUser({ id: 2, email: 'other@example.com' }));
		expect(session.getActiveUser().email).toBe('other@example.com');
		expect(session.getFavourites()).toEqual([]);
	});

	it('returns empty lists when nobody is signed in', () => {
		localStorage.clear();
		sessionStorage.clear();
		TestBed.resetTestingModule();
		const empty = TestBed.inject(UserSessionService);

		expect(empty.getFavourites()).toEqual([]);
		expect(empty.getPowerups()).toEqual([]);
		expect(empty.getSelectedHero()).toBeUndefined();
	});
});
