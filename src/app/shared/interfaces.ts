import { PowerupsNames, PowerupsTitles } from './powersups.enums';

export interface Hero {
	response?: 'success' | 'error';
	id: string;
	name: string;
	powerstats: HeroPowerStats;
	image: {
		url: string;
	};
	biography?: HeroBiography;
	appearance?: HeroAppearance;
}

export interface HeroBiography {
	['full-name']: string | string[];
	['alter-egos']: string | string[];
	aliases: string | string[];
	['place-of-birth']: string | string[];
	['first-appearance']: string | string[];
	publisher: string | string[];
	alignment: string | string[];
}

export interface HeroAppearance {
	gender: string | string[];
	race: string | string[];
	height: string[];
	weight: string[];
	['eye-color']: string | string[];
	['hair-color']: string | string[];
}

export interface HeroPowerStats {
	[PowerupsNames.Combat]: string;
	[PowerupsNames.Durability]: string;
	[PowerupsNames.Intelligence]: string;
	[PowerupsNames.Power]: string;
	[PowerupsNames.Speed]: string;
	[PowerupsNames.Strength]: string;
}

/** A battle as `GET /api/me/battles` returns it. */
export interface Battle {
	id: number;
	heroId: string;
	heroName: string;
	/** Null for battles from before the server decided them. */
	opponentId: string | null;
	opponentName: string;
	win: boolean;
	draw: boolean;
	xp: number;
	foughtAt: string;
}

/** What `POST /api/battles` returns: the opponent the server picked, waiting to be fought. */
export interface PendingBattle {
	id: number;
	opponent: Hero;
}

/** What `POST /api/battles/{id}/fight` returns; `xp` is the user's new total. */
export interface FightResult {
	battle: Battle;
	heroTotal: number;
	opponentTotal: number;
	rewards: { powerName: PowerupsNames; title: PowerupsTitles }[];
	xp: number;
	level: number;
	nextLevelXp: number;
}

export interface FightHistory {
	hero: string;
	heroId: string;
	date: Date;
	opponent: string;
	opponentId: string | null;
	result: 'win' | 'draw' | 'lost';
}

export interface AvailablePowerup {
	title: PowerupsTitles;
	powerName: PowerupsNames;
	addPowerfull: number;
	quantity: number;
}
export interface SortedFights {
	sorted: string;
	isIncrease: boolean;
}
