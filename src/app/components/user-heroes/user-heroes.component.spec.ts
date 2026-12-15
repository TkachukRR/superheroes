import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { UserHeroesComponent } from './user-heroes.component';
import { UserSessionService } from '../../shared/services/user-session.service';
import { makeHero, makeUser, signIn } from '../../../testing/heroes';

describe('UserHeroesComponent', () => {
	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		const batman = {
			...makeHero(1, 'Batman'),
			fights: [
				{ date: 'd', opponentName: 'Joker', win: 'true' as const },
				{ date: 'd', opponentName: 'Bane', win: 'false' as const }
			]
		};
		signIn(makeUser({ favourites: [batman, makeHero(2, 'Superman')], selectedHero: '1' }));
		TestBed.configureTestingModule({ providers: [provideRouter([])] });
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

		element.querySelector<HTMLButtonElement>('.hero__buttons-more')!.click();
		expect(navigate).toHaveBeenCalledWith(['/hero-info', 'Batman']);
	});
});
