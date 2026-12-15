import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { authGuard } from './auth.guard';
import { checkFavouritesGuard } from './check-favourites.guard';
import { MessageService } from './message.service';
import { makeHero, makeUser, signIn } from '../../../testing/heroes';

describe('route guards', () => {
	const run = (guard: typeof authGuard) =>
		TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
	const url = (result: unknown) => TestBed.inject(Router).serializeUrl(result as UrlTree);

	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		TestBed.configureTestingModule({ providers: [provideRouter([])] });
	});

	it('authGuard lets a signed-in user through', () => {
		signIn(makeUser());
		expect(run(authGuard)).toBe(true);
	});

	it('authGuard sends a guest to /login', () => {
		expect(url(run(authGuard))).toBe('/login');
	});

	it('authGuard sends an expired session to /login', () => {
		signIn(makeUser(), -1000);
		expect(url(run(authGuard))).toBe('/login');
	});

	it('authGuard reads the token from sessionStorage, not localStorage', () => {
		signIn(makeUser());
		sessionStorage.clear();
		expect(url(run(authGuard))).toBe('/login');
	});

	it('checkFavouritesGuard opens the battle when a hero is chosen', () => {
		signIn(makeUser({ favourites: [makeHero(1, 'Batman')] }));
		expect(run(checkFavouritesGuard)).toBe(true);
	});

	it('checkFavouritesGuard warns and sends to search without favourites', () => {
		signIn(makeUser());
		const warning = vi.spyOn(TestBed.inject(MessageService), 'warning');

		expect(url(run(checkFavouritesGuard))).toBe('/user/search');
		expect(warning).toHaveBeenCalledWith('Choose hero for battle.');
	});
});
