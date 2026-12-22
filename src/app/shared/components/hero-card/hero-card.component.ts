import { Component, ChangeDetectionStrategy, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Hero } from '../../interfaces';
import { UserSessionService } from '../../services/user-session.service';
import { NgClass } from '@angular/common';
import { HeroPhotoDirective } from '../../hero-photo.directive';
import { PowerStatsComponent } from '../power-stats/power-stats.component';

@Component({
	selector: 'app-hero-card',
	imports: [NgClass, RouterLink, HeroPhotoDirective, PowerStatsComponent],
	templateUrl: './hero-card.component.html',
	styleUrls: ['./hero-card.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class HeroCardComponent {
	private userSession = inject(UserSessionService);
	private router = inject(Router);

	public isFavourite = false;
	public isSelected = false;
	public readonly hero = input.required<Hero>();

	public addToFavourite(hero: Hero) {
		void this.userSession.addToFavourites(hero);
	}

	public removeFromFavourites(id: string) {
		void this.userSession.removeFromFavourites(id);
	}

	public setIsFavourite() {
		this.isFavourite = this.userSession.getFavourites().some((hero: Hero) => hero.id === this.hero().id);
	}

	public checkIsFavourite(): boolean {
		this.setIsFavourite();

		return this.isFavourite;
	}

	public addToSelected() {
		void this.userSession.selectHero(this.hero());
	}

	public setIsSelected() {
		this.isSelected = this.userSession.getSelectedHero() === this.hero().id;
	}

	public checkIsSelected(): boolean {
		this.setIsSelected();

		return this.isSelected;
	}

	public heroLink(): string[] {
		return ['/hero-info', this.hero().id];
	}

	public showHeroInfo() {
		void this.router.navigate(this.heroLink());
	}
}
