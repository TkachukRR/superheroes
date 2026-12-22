import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Battle } from '../../shared/interfaces';
import { UserSessionService } from '../../shared/services/user-session.service';

type Result = 'win' | 'draw' | 'lost';
type Column = 'date' | 'hero' | 'opponent' | 'result';

/** A battle as one row of the table. */
interface Fight {
	date: Date;
	hero: string;
	heroId: string;
	opponent: string;
	/** An id, or the name for battles from before stage 4, which keep only that. */
	opponentIdOrName: string;
	result: Result;
}

const RESULT_ORDER: Result[] = ['lost', 'draw', 'win'];

const COMPARE: Record<Column, (a: Fight, b: Fight) => number> = {
	date: (a, b) => a.date.getTime() - b.date.getTime(),
	hero: (a, b) => a.hero.localeCompare(b.hero),
	opponent: (a, b) => a.opponent.localeCompare(b.opponent),
	result: (a, b) => RESULT_ORDER.indexOf(a.result) - RESULT_ORDER.indexOf(b.result)
};

@Component({
	selector: 'app-user-battles-history',
	imports: [DatePipe, RouterLink],
	templateUrl: './user-battles-history.component.html',
	styleUrls: ['./user-battles-history.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UserBattlesHistoryComponent {
	private readonly battles = inject(UserSessionService).battles;
	private readonly router = inject(Router);

	protected readonly columns: { key: Column; title: string }[] = [
		{ key: 'date', title: 'Date' },
		{ key: 'hero', title: 'Hero' },
		{ key: 'opponent', title: 'Opponent' },
		{ key: 'result', title: 'Result' }
	];
	/** Null keeps the API's order, the newest battle first. */
	private readonly sort = signal<{ column: Column; ascending: boolean } | null>(null);
	private readonly rows = computed(() => this.battles().map(toFight));
	protected readonly fights = computed(() => {
		const sort = this.sort();

		return sort ? [...this.rows()].sort((a, b) => (sort.ascending ? 1 : -1) * COMPARE[sort.column](a, b)) : this.rows();
	});

	/** A new column sorts ascending; the same column again flips the order. */
	protected sortBy(column: Column): void {
		this.sort.update(sort => ({ column, ascending: sort?.column !== column || !sort.ascending }));
	}

	protected sortArrow(column: Column): string {
		return { ascending: ' ▲', descending: ' ▼', none: '' }[this.ariaSort(column)];
	}

	/** The value of `aria-sort` for a column header. */
	protected ariaSort(column: Column): 'ascending' | 'descending' | 'none' {
		const sort = this.sort();
		if (sort?.column !== column) {
			return 'none';
		}

		return sort.ascending ? 'ascending' : 'descending';
	}

	protected showHeroInfo(idOrName: string): void {
		void this.router.navigate(['/hero-info', idOrName]);
	}
}

function toFight(battle: Battle): Fight {
	return {
		date: new Date(battle.foughtAt),
		hero: battle.heroName,
		heroId: battle.heroId,
		opponent: battle.opponentName,
		opponentIdOrName: battle.opponentId ?? battle.opponentName,
		result: battle.win ? 'win' : battle.draw ? 'draw' : 'lost'
	};
}
