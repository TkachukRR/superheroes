import { Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { Router } from '@angular/router';
import { UserSessionService } from '../../shared/services/user-session.service';
import { FightHistory, SortedFights } from '../../shared/interfaces';
import { SortProperty } from './user-battles-sort-property.enum';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

@Component({
	selector: 'app-user-battles-history',
	imports: [DatePipe, RouterLink],
	templateUrl: './user-battles-history.component.html',
	styleUrls: ['./user-battles-history.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UserBattlesHistoryComponent implements OnInit {
	userSession = inject(UserSessionService);
	private router = inject(Router);

	public fights: FightHistory[] = [];
	public sortedFights: FightHistory[] = [];
	public sortedFightsState: SortedFights = {
		sorted: SortProperty.NotSorted,
		isIncrease: false
	};
	public readonly sortProperty = SortProperty;

	public ngOnInit() {
		this.setFights();
		this.sortedFights = [...this.fights];
	}

	public setFights() {
		this.fights = this.userSession.getBattles().map(battle => ({
			date: new Date(battle.foughtAt),
			hero: battle.heroName,
			opponent: battle.opponentName,
			win: battle.win
		}));
	}

	public sortBy(property: SortProperty) {
		if (this.sortedFightsState.sorted === SortProperty.NotSorted || !this.sortedFightsState.isIncrease) {
			switch (property) {
				case SortProperty.Date:
					this.sortedFights.sort((a, b) => a.date.getTime() - b.date.getTime());
					break;

				case SortProperty.Hero:
					this.sortedFights.sort((a, b) => a.hero.localeCompare(b.hero));
					break;

				case SortProperty.Opponent:
					this.sortedFights.sort((a, b) => a.opponent.localeCompare(b.opponent));
					break;

				case SortProperty.Win:
					this.sortedFights.sort((a, b) => +a.win - +b.win);
					break;

				default:
					break;
			}

			this.sortedFightsState.sorted = property;
			this.sortedFightsState.isIncrease = true;

			return;
		}

		if (this.sortedFightsState.sorted !== SortProperty.NotSorted && this.sortedFightsState.isIncrease) {
			switch (property) {
				case SortProperty.Date:
					this.sortedFights.sort((a, b) => b.date.getTime() - a.date.getTime());
					break;

				case SortProperty.Hero:
					this.sortedFights.sort((a, b) => b.hero.localeCompare(a.hero));
					break;

				case SortProperty.Opponent:
					this.sortedFights.sort((a, b) => b.opponent.localeCompare(a.opponent));
					break;
				case SortProperty.Win:
					this.sortedFights.sort((a, b) => +b.win - +a.win);
					break;

				default:
					break;
			}

			this.sortedFightsState.isIncrease = false;

			return;
		}

		this.sortedFightsState.sorted = SortProperty.NotSorted;
		this.sortedFightsState.isIncrease = false;

		this.sortedFights = [...this.fights];
	}

	public showHeroInfo(heroName: string) {
		void this.router.navigate(['/hero-info', heroName.trim().replace(' ', '_')]);
	}
}
