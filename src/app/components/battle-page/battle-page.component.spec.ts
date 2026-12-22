import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { provideRouter } from '@angular/router';
import { BattlePageComponent } from './battle-page.component';
import { MessageService } from '../../shared/services/message.service';
import { UserSessionService } from '../../shared/services/user-session.service';
import { PowerupsNames, PowerupsTitles } from '../../shared/powersups.enums';
import { AvailablePowerup, Hero } from '../../shared/interfaces';
import { makeHero } from '../../../testing/heroes';
import { FakeUserData, fakeApi, settle, signIn } from '../../../testing/fake-api';

describe('BattlePageComponent', () => {
	let fixture: ComponentFixture<BattlePageComponent>;
	let http: HttpTestingController;
	let api: ReturnType<typeof fakeApi>;
	const element = () => fixture.nativeElement as HTMLElement;
	const text = () => element().textContent?.replace(/\s+/g, ' ') ?? '';
	/** The hero's and the opponent's number in a row of the comparison. */
	const row = (name: string) => {
		const found = [...element().querySelectorAll('.compare tbody tr')].find(
			item => item.querySelector('th')?.textContent?.trim() === name
		);

		return [...(found?.querySelectorAll('td') ?? [])].map(cell => cell.textContent?.trim());
	};
	const button = (selector: string) => element().querySelector<HTMLButtonElement>(selector)!;
	const mjolnir = (quantity: number): AvailablePowerup => ({
		title: PowerupsTitles.Power,
		powerName: PowerupsNames.Power,
		addPowerfull: 10,
		quantity
	});

	/** Creates the page; the hero's request is left to the test. */
	async function create(data: Partial<FakeUserData> = {}) {
		api = fakeApi({ favourites: [makeHero(70, 'Batman')], selectedHeroId: '70', ...data });
		TestBed.configureTestingModule({ imports: [BattlePageComponent], providers: [provideRouter([]), ...api.providers] });
		http = TestBed.inject(HttpTestingController);
		await signIn();
		fixture = TestBed.createComponent(BattlePageComponent);
	}

	async function open(data: Partial<FakeUserData> = {}, hero: Hero = makeHero(70, 'Batman')) {
		await create(data);
		fixture.detectChanges();
		http.expectOne(request => request.url.endsWith('/70')).flush(hero);
		await settle(fixture);
	}

	/** Presses Fight and waits for the countdown. */
	async function fight() {
		vi.useFakeTimers();
		button('.button__fight').click();
		fixture.detectChanges();
		expect(element().querySelector('app-timer')).not.toBeNull();
		await vi.advanceTimersByTimeAsync(3100);
		vi.useRealTimers();
		await settle(fixture);
	}

	beforeEach(() => sessionStorage.clear());

	afterEach(() => {
		vi.useRealTimers();
		http.verify();
	});

	it('shows the hero and the opponent the server picked', async () => {
		await open();

		expect(text()).toContain('BATMAN');
		expect(text()).toContain('JOKER');
	});

	it('a stat the SuperHero API does not know counts as 0', async () => {
		const hero = makeHero(70, 'Batman', 50);
		hero.powerstats.combat = 'null';
		await open({}, hero);

		expect(row('combat')).toEqual(['0', '50']);
		expect(row('total')).toEqual(['250', '300']);
		expect(element().querySelectorAll('.compare tbody .compare__better').length).toBe(2);
	});

	it('a win shows the totals, XP and rewards from the server', async () => {
		await open();
		api.next = { outcome: 'win', rewards: [{ powerName: PowerupsNames.Power, title: PowerupsTitles.Power }] };
		await fight();

		expect(text()).toContain('BATMAN WINS');
		expect(text()).toContain('Batman 310 : 300 Joker');
		// The stats are 300 each; the rest is the server's random bonus.
		expect(text()).toContain('Batman: 300 stats + luck 10');
		expect(text()).toContain('Joker: 300 stats + luck 0');
		expect(text()).toContain('+30 XP');
		expect(text()).toContain(`New power-ups: ${PowerupsTitles.Power}`);
		expect(text()).not.toContain('reached');
		expect(TestBed.inject(UserSessionService).getPowerups()).toEqual([mjolnir(1)]);
	});

	it('tells about a new level', async () => {
		await open({ xp: 80 });
		await fight();

		expect(text()).toContain('Level 2 reached!');
	});

	it('the opponent can win', async () => {
		await open();
		api.next = { outcome: 'lost' };
		await fight();

		expect(text()).toContain('JOKER WINS');
		expect(text()).toContain('+10 XP');
		expect(text()).not.toContain('New power-ups');
	});

	it('a draw has no winner, and "Fight again" brings a new opponent', async () => {
		await open();
		api.next = { outcome: 'draw' };
		await fight();
		expect(text()).toContain('DRAW');
		expect(text()).not.toContain('WINS');

		api.opponents = [makeHero(9, 'Bane')];
		button('.winner__actions button').click();
		await settle(fixture);

		expect(element().querySelector('.winner')).toBeNull();
		expect(text()).toContain('BANE');
	});

	it('a chosen power-up adds 10 at once and is spent only with the fight', async () => {
		await open({ powerups: [mjolnir(2)] });
		button('.powerups__item button').click();
		await settle(fixture);

		expect(row('power')).toEqual(['60', '50']);
		expect(text()).toContain('Left: 1');
		expect(api.state.powerups).toEqual([mjolnir(2)]);

		button('.powerups__item button').click();
		await settle(fixture);
		expect(button('.powerups__item button').disabled).toBe(true);

		await fight();
		expect(api.state.powerups).toEqual([]);
		expect(TestBed.inject(UserSessionService).getPowerups()).toEqual([]);
	});

	it('keeps the new XP back until the countdown ends, or until the page is left', async () => {
		await open();
		const xp = () => TestBed.inject(UserSessionService).progress()?.xp;
		const pressed = fixture.componentInstance.fight();
		await pressed;
		expect(xp()).toBe(0);

		fixture.componentInstance.finishCountdown();
		expect(xp()).toBe(30);

		fixture.componentInstance.fightAgain();
		await settle(fixture);
		await fixture.componentInstance.fight();
		expect(xp()).toBe(30);
		fixture.destroy();
		expect(xp()).toBe(60);
	});

	it('waits for a server slower than the countdown', async () => {
		await open();
		const slow = new Subject<void>();
		api.hold = slow;
		await fight();
		expect(element().querySelector('.winner')).toBeNull();
		expect(element().querySelector('[aria-label="Waiting for the result"]')).not.toBeNull();
		expect(button('.button__fight').disabled).toBe(true);

		slow.next();
		await settle(fixture);
		expect(text()).toContain('BATMAN WINS');
	});

	it('a battle already fought elsewhere brings the next opponent', async () => {
		await open();
		const warning = vi.spyOn(TestBed.inject(MessageService), 'warning');
		api.pending = null;
		api.opponents = [makeHero(9, 'Bane')];
		await fixture.componentInstance.fight();
		await settle(fixture);

		expect(warning).toHaveBeenCalledWith('This battle is already over. Here is the next one.');
		expect(element().querySelector('app-timer')).toBeNull();
		expect(text()).toContain('BANE');
	});

	it('power-ups spent elsewhere can be chosen again', async () => {
		await open({ powerups: [mjolnir(1)] });
		const warning = vi.spyOn(TestBed.inject(MessageService), 'warning');
		fixture.componentInstance.choosePowerup(PowerupsNames.Power);
		api.state.powerups = [];
		await fixture.componentInstance.fight();
		await settle(fixture);

		expect(warning).toHaveBeenCalledWith('These power-ups are already spent. Choose again.');
		expect(row('power')).toEqual(['50', '50']);
		expect(element().querySelector('.powerups')).toBeNull();
	});

	it('when the server fails, the fight can be repeated', async () => {
		await open();
		const warning = vi.spyOn(TestBed.inject(MessageService), 'warning');
		api.failNext = true;
		await fixture.componentInstance.fight();
		await settle(fixture);
		expect(warning).toHaveBeenCalledWith('The server did not answer. Try again in a minute.');

		await fight();
		expect(text()).toContain('BATMAN WINS');
	});

	it('"Try again" loads only the fighter that failed', async () => {
		await create();
		api.failNext = true;
		fixture.detectChanges();
		http.expectOne(request => request.url.endsWith('/70')).flush(makeHero(70, 'Batman'));
		await settle(fixture);
		expect(text()).toContain('Could not load the fighters.');

		button('.load-error button').click();
		http.expectNone(request => request.url.endsWith('/70'));
		await settle(fixture);
		expect(text()).toContain('JOKER');
	});

	it.each([
		['the server does not answer', '', { status: 503, statusText: 'Service Unavailable' }],
		['there is no such hero', { response: 'error', error: 'invalid id' }, { status: 200, statusText: 'OK' }]
	])('offers "Try again" when %s for the hero', async (_case, body, options) => {
		await create();
		fixture.detectChanges();
		http.expectOne(request => request.url.endsWith('/70')).flush(body, options);
		await settle(fixture);
		expect(text()).toContain('Could not load the fighters.');

		button('.load-error button').click();
		http.expectOne(request => request.url.endsWith('/70')).flush(makeHero(70, 'Batman'));
		await settle(fixture);
		expect(text()).toContain('BATMAN');
	});
});
