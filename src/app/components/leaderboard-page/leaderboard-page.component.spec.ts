import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { LEADERBOARD_URL, LeaderboardPageComponent } from './leaderboard-page.component';
import { UserSessionService } from '../../shared/services/user-session.service';
import { fakeApi, settle, storeToken } from '../../../testing/fake-api';

describe('LeaderboardPageComponent', () => {
	const open = () => {
		TestBed.configureTestingModule({ providers: [provideRouter([]), ...fakeApi({ xp: 40 }).providers] });
		const fixture = TestBed.createComponent(LeaderboardPageComponent);
		fixture.detectChanges();

		return { fixture, element: fixture.nativeElement as HTMLElement, http: TestBed.inject(HttpTestingController) };
	};

	beforeEach(() => sessionStorage.clear());

	it('shows the players in the order of the API, without a token', async () => {
		const { fixture, element, http } = open();
		expect(element.querySelector('.lds-dual-ring')).not.toBeNull();
		const request = http.expectOne(LEADERBOARD_URL);
		expect(request.request.headers.has('Authorization')).toBe(false);
		request.flush([
			{ name: 'Robin', level: 3, xp: 320, wins: 9 },
			{ name: 'Player 12', level: 1, xp: 30, wins: 1 }
		]);
		await settle(fixture);

		const rows = [...element.querySelectorAll('tbody tr')].map(row => [...row.children].map(cell => cell.textContent));
		expect(rows).toEqual([
			['1', 'Robin', '3', '320', '9'],
			['2', 'Player 12', '1', '30', '1']
		]);
	});

	it('says so when nobody has fought yet', async () => {
		const { fixture, element, http } = open();
		http.expectOne(LEADERBOARD_URL).flush([]);
		await settle(fixture);

		expect(element.textContent).toContain('Nobody has fought yet.');
	});

	it('offers to try again when the server does not answer', async () => {
		const { fixture, element, http } = open();
		http.expectOne(LEADERBOARD_URL).flush('', { status: 503, statusText: 'Service Unavailable' });
		await settle(fixture);
		element.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
		http.expectOne(LEADERBOARD_URL).flush([{ name: 'Robin', level: 1, xp: 30, wins: 1 }]);
		await settle(fixture);

		expect(element.querySelector('tbody')?.textContent).toContain('Robin');
	});

	it('loads a signed-in user for the level in the header', async () => {
		storeToken();
		const { fixture, http } = open();
		http.expectOne(LEADERBOARD_URL).flush([]);
		await settle(fixture);

		expect(TestBed.inject(UserSessionService).progress()?.xp).toBe(40);
	});
});
