import { HeroPowerStats } from './interfaces';
import { PowerupsNames } from './powersups.enums';

/** The SuperHero API sends "null" for a stat it does not know; it counts as 0, as on the server. */
export function statValue(stats: HeroPowerStats | undefined, name: PowerupsNames): number {
	return Number(stats?.[name]) || 0;
}

export function statsTotal(stats: HeroPowerStats | undefined): number {
	return Object.values(PowerupsNames).reduce((sum, name) => sum + statValue(stats, name), 0);
}
