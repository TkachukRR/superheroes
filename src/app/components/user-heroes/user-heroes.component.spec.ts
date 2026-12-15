import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { UserHeroesComponent } from './user-heroes.component';
import { UserSessionService } from '../../shared/services/user-session.service';
import { makeHero } from '../../../testing/heroes';
import { fakeApi, makeBattle, signIn } from '../../../testing/fake-api';

describe('UserHeroesComponent', () => {
	let api: ReturnType<typeof fakeApi>;

	beforeEach(async () => {
		sessionStorage.clear();
		api = fakeApi({
			favourites: [makeHero(1, 'Batman'), makeHero(2, 'Superman')],
			selectedHeroId: '1',
			battles: [makeBattle('1', 'Batman', 'Joker', true, 'd'), makeBattle('1', 'Batman', 'Bane', false, 'd')]
		});
		TestBed.configureTestingModule({ providers: [provideRouter([]), ...api.providers] });
		await signIn();
	});

	it('shows each favourite with its fight stats', async () => {
		const fixture = TestBed.createComponent(UserHeroesComponent);
		await fixture.whenStable();
		const cards = (fixture.nativeElement as HTMLElement).querySelectorAll('app-favourite-hero-card');

		expect(cards.length).toBe(2);
		expect(cards[0].textContent?.replace(/\s+/g, ' ')).toContain('fights: 2wins: 1defeats: 1');
		expect(cards[0].querySelector('.hero__buttons-select')?.textContent?.trim()).toBe('Selected');
	});

	it('removing a favourite removes its card', async () => {
		const fixture = TestBed.createComponent(UserHeroesComponent);
		await fixture.whenStable();

		(fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.hero__buttons-favourites')!.click();
		await fixture.whenStable();

		expect((fixture.nativeElement as HTMLElement).querySelectorAll('app-favourite-hero-card').length).toBe(1);
		expect(
			TestBed.inject(UserSessionService)
				.getFavourites()
				.map(hero => hero.name)
		).toEqual(['Superman']);
		expect(api.state.favourites.map(hero => hero.name)).toEqual(['Superman']);
		expect(api.state.selectedHeroId).toBeNull();
	});

	it('selects another favourite and opens a hero page', async () => {
		const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
		const fixture = TestBed.createComponent(UserHeroesComponent);
		await fixture.whenStable();
		const element = fixture.nativeElement as HTMLElement;

		element.querySelectorAll<HTMLButtonElement>('.hero__buttons-select')[1].click();
		await fixture.whenStable();
		expect([...element.querySelectorAll('.hero__buttons-select')].map(button => button.textContent?.trim())).toEqual([
			'Select',
			'Selected'
		]);
		expect(api.state.selectedHeroId).toBe('2');

		element.querySelector<HTMLButtonElement>('.hero__buttons-more')!.click();
		expect(navigate).toHaveBeenCalledWith(['/hero-info', 'Batman']);
	});

	it('with no favourites, says so and links to the search', async () => {
		TestBed.resetTestingModule();
		TestBed.configureTestingModule({ providers: [provideRouter([]), ...fakeApi().providers] });
		await signIn();
		const fixture = TestBed.createComponent(UserHeroesComponent);
		await fixture.whenStable();
		const element = fixture.nativeElement as HTMLElement;

		expect(element.textContent).toContain('No favourite heroes yet.');
		expect(element.querySelector('.empty a')?.getAttribute('href')).toBe('/user/search');
	});
});
