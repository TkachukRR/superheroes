import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { UserBattlesHistoryComponent } from './user-battles-history.component';
import { fakeApi, makeBattle, signIn } from '../../../testing/fake-api';

describe('UserBattlesHistoryComponent', () => {
	let fixture: ComponentFixture<UserBattlesHistoryComponent>;
	const column = (index: number) =>
		[...(fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr')].map(row => row.children[index].textContent?.trim());
	const sortBy = async (index: number) => {
		(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('th button')[index].click();
		await fixture.whenStable();
	};

	beforeEach(async () => {
		sessionStorage.clear();
		// The API returns the newest battle first; a battle stays after its hero leaves the favourites.
		const api = fakeApi({
			battles: [
				makeBattle('1', 'Batman', 'Joker', true, '2024-01-02T10:00:00Z'),
				makeBattle('1', 'Batman', 'Bane', false, '2024-01-01T10:00:00Z'),
				{ ...makeBattle('2', 'Superman', 'Zod', true, '2024-01-03T10:00:00Z'), opponentId: '731' }
			]
		});
		TestBed.configureTestingModule({ providers: [provideRouter([]), ...api.providers] });
		await signIn();
		fixture = TestBed.createComponent(UserBattlesHistoryComponent);
		await fixture.whenStable();
	});

	it('lists the battles from the API', () => {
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

	it('another column always starts ascending, and the header tells the order', async () => {
		const header = (index: number) => (fixture.nativeElement as HTMLElement).querySelectorAll('th')[index];
		await sortBy(2);
		expect(header(2).getAttribute('aria-sort')).toBe('ascending');
		expect(header(2).textContent).toContain('▲');

		await sortBy(1);
		expect(column(1)).toEqual(['Batman', 'Batman', 'Superman']);
		expect(header(1).getAttribute('aria-sort')).toBe('ascending');
		expect(header(2).getAttribute('aria-sort')).toBe('none');

		await sortBy(1);
		expect(header(1).getAttribute('aria-sort')).toBe('descending');
		expect(header(1).textContent).toContain('▼');
	});

	it('opens the hero page from a row', () => {
		const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
		(fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('tbody .history__col-opponent button')!.click();
		expect(navigate).toHaveBeenCalledWith(['/hero-info', 'Joker']);

		(fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('tbody .history__col-hero button')!.click();
		expect(navigate).toHaveBeenLastCalledWith(['/hero-info', '1']);
	});

	it('opens an opponent by id when the battle has one, and shows a draw', async () => {
		const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
		(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('tbody .history__col-opponent button')[2].click();
		expect(navigate).toHaveBeenCalledWith(['/hero-info', '731']);

		TestBed.resetTestingModule();
		const draw = { ...makeBattle('1', 'Batman', 'Bane', false, '2024-01-01T10:00:00Z'), draw: true };
		TestBed.configureTestingModule({ providers: [provideRouter([]), ...fakeApi({ battles: [draw] }).providers] });
		await signIn();
		fixture = TestBed.createComponent(UserBattlesHistoryComponent);
		await fixture.whenStable();
		expect(column(3)).toEqual(['draw']);
	});

	it('with no battles, shows a link to the battle instead of an empty table', async () => {
		TestBed.resetTestingModule();
		TestBed.configureTestingModule({ providers: [provideRouter([]), ...fakeApi().providers] });
		await signIn();
		fixture = TestBed.createComponent(UserBattlesHistoryComponent);
		await fixture.whenStable();
		const element = fixture.nativeElement as HTMLElement;

		expect(element.querySelector('table')).toBeNull();
		expect(element.textContent).toContain('No battles yet.');
		expect(element.querySelector('.empty a')?.getAttribute('href')).toBe('/battle');
	});
});
