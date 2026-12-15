import { TestBed } from '@angular/core/testing';
import { LocalStorageService } from './localStorage.service';
import { makeHero, makeUser } from '../../../testing/heroes';

describe('LocalStorageService', () => {
	let storage: LocalStorageService;

	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		storage = TestBed.inject(LocalStorageService);
	});

	it('starts with no registered users and an empty session', () => {
		expect(storage.getRegisteredUsers()).toEqual([]);
		expect(storage.getUserSession()).toEqual({});
	});

	it('registers users and finds them by email and id', () => {
		storage.addNewUserToRegistered(makeUser());
		storage.addNewUserToRegistered(makeUser({ id: 2, email: 'two@example.com' }));

		expect(storage.getRegisteredUsers().map(user => user.email)).toEqual(['demo@example.com', 'two@example.com']);
		expect(storage.getFullUserInfoByEmail('two@example.com').id).toBe(2);
		expect(storage.getFullUserInfoById(1).email).toBe('demo@example.com');
	});

	it('updates favourites, selected hero and power-ups but keeps the name', () => {
		storage.addNewUserToRegistered(makeUser());
		storage.updateRegisteredUserByEmail(makeUser({ name: 'changed', favourites: [makeHero(1, 'Batman')], selectedHero: '1' }));

		const user = storage.getFullUserInfoByEmail('demo@example.com');
		expect(user.name).toBe('demo');
		expect(user.selectedHero).toBe('1');
		expect(user.favourites.length).toBe(1);
		expect(storage.getRegisteredUsers().length).toBe(1);
	});

	it('drops records with plain-text passwords from the old browser-only login', () => {
		localStorage.setItem('registeredUsers', JSON.stringify([{ ...makeUser({ id: 111 }), password: '111' }]));
		storage.startSession({ id: 7, email: 'hero@gmail.com', name: 'hero' });

		expect(localStorage.getItem('registeredUsers')).not.toContain('password');
		expect(storage.getRegisteredUsers().map(user => user.id)).toEqual([7]);
	});

	it('starts a session for the API user, creating an empty record only the first time', () => {
		const first = storage.startSession({ id: 7, email: 'hero@gmail.com', name: 'hero' });
		expect(first).toEqual({ id: 7, email: 'hero@gmail.com', name: 'hero', favourites: [], selectedHero: '', powerUps: [] });
		expect(storage.getUserSession()).toEqual({ userId: 7 });

		storage.updateRegisteredUserByEmail({ ...first, selectedHero: '70' });
		expect(storage.startSession({ id: 7, email: 'hero@gmail.com', name: 'hero' }).selectedHero).toBe('70');
		expect(storage.getRegisteredUsers().length).toBe(1);

		storage.removeUserSession();
		expect(storage.getUserSession()).toEqual({});
	});
});
