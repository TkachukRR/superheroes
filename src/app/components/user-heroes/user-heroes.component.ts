import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { UserSessionService } from '../../shared/services/user-session.service';
import { FavouriteHeroCardComponent } from '../favourite-hero-card/favourite-hero-card.component';
import { RouterLink } from '@angular/router';

@Component({
	selector: 'app-user-heroes',
	imports: [FavouriteHeroCardComponent, RouterLink],
	templateUrl: './user-heroes.component.html',
	styleUrls: ['./user-heroes.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UserHeroesComponent {
	public readonly favouriteHeroes = inject(UserSessionService).favourites;
}
