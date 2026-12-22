import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Hero } from '../../shared/interfaces';
import { statValue, statsTotal } from '../../shared/power-stats';
import { PowerupsNames } from '../../shared/powersups.enums';

/** Both fighters' power stats side by side, the higher one highlighted. */
@Component({
	selector: 'app-fighters-comparison',
	templateUrl: './fighters-comparison.component.html',
	styleUrls: ['./fighters-comparison.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class FightersComparisonComponent {
	public readonly hero = input.required<Hero>();
	public readonly opponent = input.required<Hero>();

	public readonly rows = computed(() => {
		const hero = this.hero().powerstats;
		const opponent = this.opponent().powerstats;

		return [
			...Object.values(PowerupsNames).map(name => ({
				name: String(name),
				hero: statValue(hero, name),
				opponent: statValue(opponent, name)
			})),
			{ name: 'total', hero: statsTotal(hero), opponent: statsTotal(opponent) }
		];
	});
}
