import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BattlePageComponent } from './battle-page.component';
import { RandomNumberService } from '../../shared/services/random-number.service';
import { UserSessionService } from '../../shared/services/user-session.service';
import { LocalStorageService } from '../../shared/services/localStorage.service';
import { PowerupsNames, PowerupsTitles } from '../../shared/powersups.enums';
import { makeHero, makeUser, signIn } from '../../../testing/heroes';

describe('BattlePageComponent', () => {
	let fixture: ComponentFixture<BattlePageComponent>;
	let http: HttpTestingController;
	let random: number[];
	const text = () => (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ') ?? '';

	/** Opens the battle: the hero has every stat at `heroStat`, the opponent at `opponentStat`. */
	async function open(heroStat: number, opponentStat: number, powerUps = makeUser().powerUps) {
		signIn(makeUser({ favourites: [makeHero(70, 'Batman')], selectedHero: '70', powerUps }));
		fixture = TestBed.createComponent(BattlePageComponent);
		fixture.detectChanges();
		http.expectOne(request => request.url.endsWith('/70')).flush(makeHero(70, 'Batman', heroStat));
		const opponent = { ...makeHero(5, 'Joker', opponentStat) };
		opponent.powerstats.combat = 'null';
		http.expectOne(request => request.url.endsWith('/5')).flush(opponent);
		await fixture.whenStable();
	}

	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		// Opponent id 5, then random powers and power-ups as queued by each test.
		random = [5];
		TestBed.configureTestingModule({
			imports: [BattlePageComponent],
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: RandomNumberService, useValue: { getRandomNumber: () => random.shift() ?? 0 } }
			]
		});
		http = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		http.verify();
		vi.useRealTimers();
	});

	it('shows both fighters; a "null" opponent stat counts as 0', async () => {
		await open(50, 40);

		expect(text()).toContain('BATMAN');
		expect(text()).toContain('JOKER');
		expect(text()).toContain('combat: 0');
	});

	it('the hero wins, gets power-ups and the fight is saved after the countdown', async () => {
		await open(50, 40);
		vi.useFakeTimers();
		// Random powers 0 and 0, two power-ups: Mjolnir (index 3), Flash boots (index 4).
		random.push(0, 0, 2, 3, 4);

		(fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.button__fight')!.click();
		fixture.detectChanges();
		expect(fixture.nativeElement.querySelector('app-timer')).not.toBeNull();

		vi.advanceTimersByTime(3100);
		await fixture.whenStable();

		expect(text()).toContain('BATMAN WIN');
		expect(text()).toContain(`added powerups: ${PowerupsTitles.Power},${PowerupsTitles.Speed}`);
		const saved = TestBed.inject(LocalStorageService).getFullUserInfoByEmail('demo@example.com');
		expect(saved.favourites[0].fights?.[0]).toEqual(expect.objectContaining({ opponentName: 'Joker', win: 'true' }));
		expect(saved.powerUps.map(powerup => powerup.title)).toEqual([PowerupsTitles.Power, PowerupsTitles.Speed]);
	});

	it('the opponent wins and the loss is saved', async () => {
		await open(10, 90);
		vi.useFakeTimers();
		random.push(0, 0);

		fixture.componentInstance.fight();
		fixture.detectChanges();
		vi.advanceTimersByTime(3100);
		await fixture.whenStable();

		expect(text()).toContain('JOKER WIN');
		expect(TestBed.inject(UserSessionService).getFavourites()[0].fights?.[0].win).toBe('false');
	});

	it('a power-up adds 10 to the stat and is spent', async () => {
		await open(50, 40, [{ title: PowerupsTitles.Power, powerName: PowerupsNames.Power, addPowerfull: 10, quantity: 1 }]);
		expect(text()).toContain('Left: 1');

		(fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.powerups__item button')!.click();
		await fixture.whenStable();

		expect(fixture.componentInstance.hero()?.powerstats.power).toBe('60');
		expect(TestBed.inject(UserSessionService).getPowerups()).toEqual([]);
		expect(fixture.nativeElement.querySelector('.powerups')).toBeNull();
	});
});
