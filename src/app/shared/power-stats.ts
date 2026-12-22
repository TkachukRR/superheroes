import { HeroPowerStats } from './interfaces';
import { PowerStat } from './powerups.enums';

/** Every power-up adds this much to its stat (the API's PowerupBonus). */
export const POWERUP_BONUS = 10;

/** The SuperHero API sends "null" for a stat it does not know; it counts as 0, as on the server. */
export function statValue(stats: HeroPowerStats | undefined, name: PowerStat): number {
	return Number(stats?.[name]) || 0;
}

export function statsTotal(stats: HeroPowerStats | undefined): number {
	return Object.values(PowerStat).reduce((sum, name) => sum + statValue(stats, name), 0);
}
