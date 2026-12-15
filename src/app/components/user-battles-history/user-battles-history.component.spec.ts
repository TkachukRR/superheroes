import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { UserBattlesHistoryComponent } from './user-battles-history.component';
import { makeHero, makeUser, signIn } from '../../../testing/heroes';

describe('UserBattlesHistoryComponent', () => {
	let fixture: ComponentFixture<UserBattlesHistoryComponent>;
	const column = (index: number) =>
		[...(fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr')].map(row => row.children[index].textContent?.trim());
	const sortBy = async (index: number) => {
		(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('th')[index].click();
		await fixture.whenStable();
	};

	beforeEach(async () => {
		localStorage.clear();
		sessionStorage.clear();
		const batman = {
			...makeHero(1, 'Batman'),
			fights: [
				{ date: '2024-01-02T10:00:00Z', opponentName: 'Joker', win: 'true' as const },
				{ date: '2024-01-01T10:00:00Z', opponentName: 'Bane', win: 'false' as const }
			]
		};
		const superman = {
			...makeHero(2, 'Superman'),
			fights: [{ date: '2024-01-03T10:00:00Z', opponentName: 'Zod', win: 'true' as const }]
		};
		signIn(makeUser({ favourites: [batman, superman] }));
		TestBed.configureTestingModule({ providers: [provideRouter([])] });
		fixture = TestBed.createComponent(UserBattlesHistoryComponent);
		await fixture.whenStable();
	});

	it('lists the fights of all favourite heroes', () => {
		expect(column(1)).toEqual(['Batman', 'Batman', 'Superman']);
		expect(column(3)).toEqual(['win', 'lost', 'win']);
	});

	it('sorts ascending, then descending, by each column', async () => {
		await sortBy(2);
		expect(column(2)).toEqual(['Bane', 'Joker', 'Zod']);
		await sortBy(2);
		expect(column(2)).toEqual(['Zod', 'Joker', 'Bane']);

		await sortBy(0);
		expect(column(2)).toEqual(['Bane', 'Joker', 'Zod']);
		await sortBy(0);
		expect(column(2)).toEqual(['Zod', 'Joker', 'Bane']);

		await sortBy(1);
		expect(column(1)).toEqual(['Batman', 'Batman', 'Superman']);
		await sortBy(1);
		expect(column(1)).toEqual(['Superman', 'Batman', 'Batman']);

		await sortBy(3);
		expect(column(3)).toEqual(['lost', 'win', 'win']);
		await sortBy(3);
		expect(column(3)).toEqual(['win', 'win', 'lost']);
	});

	it('opens the hero page from a row', () => {
		const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
		(fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('tbody .history__col-opponent')!.click();
		expect(navigate).toHaveBeenCalledWith(['/hero-info', 'Joker']);
	});
});
