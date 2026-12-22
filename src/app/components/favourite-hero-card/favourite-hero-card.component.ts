import { Component, ChangeDetectionStrategy, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { Hero } from '../../shared/interfaces';
import { UserSessionService } from '../../shared/services/user-session.service';
import { HeroPhotoDirective } from '../../shared/hero-photo.directive';

@Component({
	selector: 'app-favourite-hero-card',
	imports: [HeroPhotoDirective],
	templateUrl: './favourite-hero-card.component.html',
	styleUrls: ['./favourite-hero-card.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class FavouriteHeroCardComponent {
	private readonly userSession = inject(UserSessionService);
	private readonly router = inject(Router);

	public readonly hero = input.required<Hero>();

	protected readonly isSelected = computed(() => this.userSession.isSelected(this.hero().id));
	protected readonly fights = computed(() => this.userSession.battles().filter(battle => battle.heroId === this.hero().id));
	protected readonly wins = computed(() => this.fights().filter(battle => battle.win).length);
	protected readonly defeats = computed(() => this.fights().filter(battle => !battle.win && !battle.draw).length);

	protected remove(): void {
		void this.userSession.removeFromFavourites(this.hero().id);
	}

	protected select(): void {
		void this.userSession.selectHero(this.hero());
	}

	protected showHeroInfo(): void {
		void this.router.navigate(['/hero-info', this.hero().id]);
	}
}
