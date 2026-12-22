import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { HeroPowerStats } from '../../interfaces';
import { statValue } from '../../power-stats';
import { PowerStat } from '../../powerups.enums';

/** A hero's six power stats as bars from 0 to 100. */
@Component({
	selector: 'app-power-stats',
	templateUrl: './power-stats.component.html',
	styleUrls: ['./power-stats.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class PowerStatsComponent {
	public readonly powerstats = input.required<HeroPowerStats>();

	public readonly stats = computed(() =>
		Object.values(PowerStat).map(name => ({ name, value: statValue(this.powerstats(), name) }))
	);
}
