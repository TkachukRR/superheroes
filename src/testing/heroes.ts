import { Hero, RegisteredUser } from '../app/shared/interfaces';

/** A hero as the SuperHero API returns it; every power stat is `stat`. */
export function makeHero(id: number | string, name: string, stat = 50): Hero {
	const value = String(stat);

	return {
		response: 'success',
		id: String(id),
		name,
		powerstats: { combat: value, durability: value, intelligence: value, power: value, speed: value, strength: value },
		image: { url: `https://example.org/${id}.jpg` },
		biography: { 'full-name': name, publisher: 'Marvel' } as never,
		appearance: { gender: 'Male', race: 'Human' } as never
	};
}

export function makeUser(overrides: Partial<RegisteredUser> = {}): RegisteredUser {
	return {
		id: 1,
		email: 'demo@example.com',
		name: 'demo',
		favourites: [],
		selectedHero: '',
		powerUps: [],
		...overrides
	};
}

/**
 * Signs the user in the way the login page does: a JWT from the API in sessionStorage
 * and the user's data in localStorage.
 */
export function signIn(user: RegisteredUser, expiresInMs = 3600_000): void {
	sessionStorage.setItem(
		'auth',
		JSON.stringify({ token: 'test-token', expiresAt: new Date(Date.now() + expiresInMs).toISOString() })
	);
	localStorage.setItem('registeredUsers', JSON.stringify([user]));
	localStorage.setItem('session', JSON.stringify({ userId: user.id }));
}
