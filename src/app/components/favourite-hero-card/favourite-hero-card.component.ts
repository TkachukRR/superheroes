import { Component, ChangeDetectionStrategy, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { Hero } from '../../shared/interfaces';
import { UserSessionService } from '../../shared/services/user-session.service';
import { NgClass } from '@angular/common';
import { HeroPhotoDirective } from '../../shared/hero-photo.directive';

@Component({
	selector: 'app-favourite-hero-card',
	imports: [NgClass, HeroPhotoDirective],
	templateUrl: './favourite-hero-card.component.html',
	styleUrls: ['./favourite-hero-card.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class FavouriteHeroCardComponent {
	private userSession = inject(UserSessionService);
	private router = inject(Router);

	public isFavourite = false;
	public isSelected = false;
	public readonly hero = input.required<Hero>();

	private readonly fights = computed(() => this.userSession.getBattles().filter(battle => battle.heroId === this.hero().id));
	public readonly fightsQuantity = computed(() => this.fights().length);
	public readonly winsQuantity = computed(() => this.fights().filter(battle => battle.win).length);
	public readonly defeatsQuantity = computed(() => this.fights().filter(battle => !battle.win && !battle.draw).length);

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

	public showHeroInfo() {
		void this.router.navigate(['/hero-info', this.hero().id]);
	}
}
