import { Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { Router } from '@angular/router';
import { UserSessionService } from '../../shared/services/user-session.service';
import { FightHistory, SortedFights } from '../../shared/interfaces';
import { SortProperty } from './user-battles-sort-property.enum';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

const RESULT_ORDER: FightHistory['result'][] = ['lost', 'draw', 'win'];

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
			heroId: battle.heroId,
			opponent: battle.opponentName,
			opponentId: battle.opponentId,
			result: battle.win ? 'win' : battle.draw ? 'draw' : 'lost'
		}));
	}

	/** A new column sorts ascending; the same column again flips the order. */
	public sortBy(property: SortProperty) {
		const ascending = this.sortedFightsState.sorted !== property || !this.sortedFightsState.isIncrease;
		const compare: Record<string, (a: FightHistory, b: FightHistory) => number> = {
			[SortProperty.Date]: (a, b) => a.date.getTime() - b.date.getTime(),
			[SortProperty.Hero]: (a, b) => a.hero.localeCompare(b.hero),
			[SortProperty.Opponent]: (a, b) => a.opponent.localeCompare(b.opponent),
			[SortProperty.Win]: (a, b) => RESULT_ORDER.indexOf(a.result) - RESULT_ORDER.indexOf(b.result)
		};
		this.sortedFights = [...this.fights].sort((a, b) => (ascending ? 1 : -1) * compare[property](a, b));
		this.sortedFightsState = { sorted: property, isIncrease: ascending };
	}

	public sortArrow(property: SortProperty): string {
		const sort = this.ariaSort(property);

		return sort === 'ascending' ? ' ▲' : sort === 'descending' ? ' ▼' : '';
	}

	/** The value of `aria-sort` for a column header. */
	public ariaSort(property: SortProperty): 'ascending' | 'descending' | 'none' {
		if (this.sortedFightsState.sorted !== property) {
			return 'none';
		}

		return this.sortedFightsState.isIncrease ? 'ascending' : 'descending';
	}

	/** Opens a hero by id; battles from before stage 4 keep only the opponent's name. */
	public showHeroInfo(idOrName: string) {
		void this.router.navigate(['/hero-info', idOrName]);
	}
}
