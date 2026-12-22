import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { HeroPowerStats } from '../../interfaces';
import { PowerupsNames } from '../../powersups.enums';

/** A hero's six power stats as bars from 0 to 100. */
@Component({
	selector: 'app-power-stats',
	templateUrl: './power-stats.component.html',
	styleUrls: ['./power-stats.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class PowerStatsComponent {
	public readonly powerstats = input.required<HeroPowerStats>();

	/** The SuperHero API sends "null" for a stat it does not know; it counts as 0, as in a battle. */
	public readonly stats = computed(() =>
		Object.values(PowerupsNames).map(name => ({ name, value: Number(this.powerstats()[name]) || 0 }))
	);
}
