import { Component, ChangeDetectionStrategy, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Hero } from '../../interfaces';
import { UserSessionService } from '../../services/user-session.service';
import { HeroPhotoDirective } from '../../hero-photo.directive';
import { PowerStatsComponent } from '../power-stats/power-stats.component';

@Component({
	selector: 'app-hero-card',
	imports: [RouterLink, HeroPhotoDirective, PowerStatsComponent],
	templateUrl: './hero-card.component.html',
	styleUrls: ['./hero-card.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class HeroCardComponent {
	private readonly userSession = inject(UserSessionService);
	private readonly router = inject(Router);

	public readonly hero = input.required<Hero>();

	protected readonly isFavourite = computed(() => this.userSession.isFavourite(this.hero().id));
	protected readonly isSelected = computed(() => this.userSession.isSelected(this.hero().id));
	protected readonly heroLink = computed(() => ['/hero-info', this.hero().id]);

	protected toggleFavourite(): void {
		if (this.isFavourite()) {
			void this.userSession.removeFromFavourites(this.hero().id);
		} else {
			void this.userSession.addToFavourites(this.hero());
		}
	}

	protected select(): void {
		void this.userSession.selectHero(this.hero());
	}

	protected showHeroInfo(): void {
		void this.router.navigate(this.heroLink());
	}
}
