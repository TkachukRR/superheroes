import { Hero } from '../app/shared/interfaces';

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
