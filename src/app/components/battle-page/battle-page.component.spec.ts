import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { provideRouter } from '@angular/router';
import { BattlePageComponent } from './battle-page.component';
import { RandomNumberService } from '../../shared/services/random-number.service';
import { UserSessionService } from '../../shared/services/user-session.service';
import { PowerupsNames, PowerupsTitles } from '../../shared/powersups.enums';
import { AvailablePowerup } from '../../shared/interfaces';
import { makeHero } from '../../../testing/heroes';
import { fakeApi, signIn } from '../../../testing/fake-api';

describe('BattlePageComponent', () => {
	let fixture: ComponentFixture<BattlePageComponent>;
	let http: HttpTestingController;
	let random: number[];
	const text = () => (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ') ?? '';

	/** Opens the battle: the hero has every stat at `heroStat`, the opponent at `opponentStat`. */
	let api: ReturnType<typeof fakeApi>;

	async function open(heroStat: number, opponentStat: number, powerups: AvailablePowerup[] = []) {
		api = fakeApi({ favourites: [makeHero(70, 'Batman')], selectedHeroId: '70', powerups });
		TestBed.configureTestingModule({
			imports: [BattlePageComponent],
			providers: [
				provideRouter([]),
				...api.providers,
				{ provide: RandomNumberService, useValue: { getRandomNumber: () => random.shift() ?? 0 } }
			]
		});
		http = TestBed.inject(HttpTestingController);
		await signIn();
		fixture = TestBed.createComponent(BattlePageComponent);
		fixture.detectChanges();
		http.expectOne(request => request.url.endsWith('/70')).flush(makeHero(70, 'Batman', heroStat));
		const opponent = { ...makeHero(5, 'Joker', opponentStat) };
		opponent.powerstats.combat = 'null';
		http.expectOne(request => request.url.endsWith('/5')).flush(opponent);
		await fixture.whenStable();
	}

	beforeEach(() => {
		sessionStorage.clear();
		// Opponent id 5, then random powers and power-ups as queued by each test.
		random = [5];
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
		expect(text()).toContain(`New power-ups: ${PowerupsTitles.Power}, ${PowerupsTitles.Speed}`);
		expect(api.state.battles[0]).toEqual(
			expect.objectContaining({ heroId: '70', heroName: 'Batman', opponentName: 'Joker', win: true })
		);
		expect(api.state.powerups.map(powerup => [powerup.title, powerup.quantity])).toEqual([
			[PowerupsTitles.Power, 1],
			[PowerupsTitles.Speed, 1]
		]);
	});

	it('offers "Try again" when a fighter does not load, and then loads only the missing one', async () => {
		api = fakeApi({ favourites: [makeHero(70, 'Batman')], selectedHeroId: '70' });
		TestBed.configureTestingModule({
			imports: [BattlePageComponent],
			providers: [...api.providers, { provide: RandomNumberService, useValue: { getRandomNumber: () => random.shift() ?? 0 } }]
		});
		http = TestBed.inject(HttpTestingController);
		await signIn();
		fixture = TestBed.createComponent(BattlePageComponent);
		fixture.detectChanges();
		http.expectOne(request => request.url.endsWith('/70')).flush(makeHero(70, 'Batman', 50));
		http.expectOne(request => request.url.endsWith('/5')).flush('', { status: 503, statusText: 'Service Unavailable' });
		await fixture.whenStable();

		expect(text()).toContain('Could not load the fighters.');
		expect(fixture.nativeElement.querySelector('.lds-dual-ring')).toBeNull();

		random.push(6);
		(fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.load-error button')!.click();
		http.expectOne(request => request.url.endsWith('/6')).flush(makeHero(6, 'Joker', 40));
		await fixture.whenStable();

		expect(text()).toContain('JOKER');
		expect(text()).not.toContain('Could not load');
	});

	it('"Try again" while the other fighter is still loading does not request it twice', async () => {
		api = fakeApi({ favourites: [makeHero(70, 'Batman')], selectedHeroId: '70' });
		TestBed.configureTestingModule({
			imports: [BattlePageComponent],
			providers: [...api.providers, { provide: RandomNumberService, useValue: { getRandomNumber: () => random.shift() ?? 0 } }]
		});
		http = TestBed.inject(HttpTestingController);
		await signIn();
		fixture = TestBed.createComponent(BattlePageComponent);
		fixture.detectChanges();
		const opponent = http.expectOne(request => request.url.endsWith('/5'));
		http.expectOne(request => request.url.endsWith('/70')).flush('', { status: 503, statusText: 'Service Unavailable' });
		await fixture.whenStable();

		random.push(6);
		(fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.load-error button')!.click();
		http.expectNone(request => request.url.endsWith('/6'));
		http.expectOne(request => request.url.endsWith('/70')).flush(makeHero(70, 'Batman', 50));
		opponent.flush(makeHero(5, 'Joker', 40));
		await fixture.whenStable();

		expect(text()).toContain('BATMAN');
		expect(text()).toContain('JOKER');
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
		expect(TestBed.inject(UserSessionService).getBattles()[0].win).toBe(false);
		expect(api.state.battles[0].win).toBe(false);
	});

	it('a reward the API stores after "Fight again" is not shown for the next fight', async () => {
		await open(50, 40);
		vi.useFakeTimers();
		// Random powers 0 and 0, one power-up: Mjolnir (index 3).
		random.push(0, 0, 1, 3);
		const slow = new Subject<void>();
		api.hold = slow;
		fixture.componentInstance.fight();
		api.hold = null;
		vi.advanceTimersByTime(3100);
		fixture.detectChanges();
		vi.useRealTimers();

		random.push(9);
		fixture.componentInstance.fightAgain();
		http.expectOne(request => request.url.endsWith('/70')).flush(makeHero(70, 'Batman', 50));
		http.expectOne(request => request.url.endsWith('/9')).flush(makeHero(9, 'Bane', 30));
		slow.next();
		await fixture.whenStable();

		expect(api.state.powerups.map(powerup => powerup.title)).toEqual([PowerupsTitles.Power]);
		expect(fixture.componentInstance.gotPowerups()).toEqual([]);
	});

	it('equal power is a draw, and "Fight again" brings a new opponent', async () => {
		// 6 × 50 against 5 × 60: the opponent's "null" combat counts as 0.
		await open(50, 60);
		vi.useFakeTimers();
		random.push(0, 0);

		fixture.componentInstance.fight();
		fixture.detectChanges();
		vi.advanceTimersByTime(3100);
		await fixture.whenStable();
		expect(text()).toContain('DRAW');
		expect(text()).not.toContain('WIN');

		vi.useRealTimers();
		random.push(9);
		(fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.winner__actions button')!.click();
		http.expectOne(request => request.url.endsWith('/70')).flush(makeHero(70, 'Batman', 50));
		http.expectOne(request => request.url.endsWith('/9')).flush(makeHero(9, 'Bane', 30));
		await fixture.whenStable();

		expect(fixture.nativeElement.querySelector('.winner')).toBeNull();
		expect(text()).toContain('BANE');
		expect((fixture.nativeElement as HTMLElement).querySelector('.winner__actions')).toBeNull();
	});

	it('a power-up adds 10 to the stat and is spent', async () => {
		await open(50, 40, [{ title: PowerupsTitles.Power, powerName: PowerupsNames.Power, addPowerfull: 10, quantity: 1 }]);
		expect(text()).toContain('Left: 1');

		(fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.powerups__item button')!.click();
		await fixture.whenStable();

		expect(fixture.componentInstance.hero()?.powerstats.power).toBe('60');
		expect(TestBed.inject(UserSessionService).getPowerups()).toEqual([]);
		expect(api.state.powerups).toEqual([]);
		expect(fixture.nativeElement.querySelector('.powerups')).toBeNull();
	});

	it('gives no bonus when the API refuses to spend the power-up', async () => {
		await open(50, 40, [{ title: PowerupsTitles.Power, powerName: PowerupsNames.Power, addPowerfull: 10, quantity: 1 }]);
		api.state.powerups = [];
		api.failNext = true;

		await fixture.componentInstance.addPower(PowerupsNames.Power);
		await fixture.whenStable();

		expect(fixture.componentInstance.hero()?.powerstats.power).toBe('50');
		expect(TestBed.inject(UserSessionService).getPowerups()).toEqual([]);
	});

	it('the fight waits until the API has spent a power-up, so its bonus counts', async () => {
		await open(50, 40, [{ title: PowerupsTitles.Power, powerName: PowerupsNames.Power, addPowerfull: 10, quantity: 1 }]);
		const slow = new Subject<void>();
		api.hold = slow;
		const fightButton = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.button__fight')!;

		const spending = fixture.componentInstance.addPower(PowerupsNames.Power);
		fixture.detectChanges();
		expect(fightButton().disabled).toBe(true);
		fixture.componentInstance.fight();
		expect(fixture.componentInstance.showTimer()).toBe(false);

		slow.next();
		await spending;
		fixture.detectChanges();
		expect(fixture.componentInstance.hero()?.powerstats.power).toBe('60');
		expect(fightButton().disabled).toBe(false);
	});

	it('announces only the power-ups the API stored', async () => {
		await open(50, 40);
		vi.useFakeTimers();
		// Random powers 0 and 0, two power-ups: Mjolnir (index 3), Flash boots (index 4); the first one fails.
		random.push(0, 0, 2, 3, 4);
		api.failNext = true;

		fixture.componentInstance.fight();
		await vi.advanceTimersByTimeAsync(3100);
		await fixture.whenStable();

		expect(fixture.componentInstance.gotPowerups()).toEqual([PowerupsTitles.Speed]);
		expect(api.state.powerups.map(powerup => powerup.title)).toEqual([PowerupsTitles.Speed]);
	});
});
