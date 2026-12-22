import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { HeroCardComponent } from '../../shared/components/hero-card/hero-card.component';
import { Hero } from '../../shared/interfaces';

@Component({
	selector: 'app-heroes-list',
	imports: [HeroCardComponent],
	templateUrl: './heroes-list.component.html',
	styleUrls: ['./heroes-list.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class HeroesListComponent {
	public readonly heroes = input.required<Hero[]>();
}
