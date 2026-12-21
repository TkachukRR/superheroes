import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { authGuard, guestGuard } from './auth.guard';
import { checkFavouritesGuard } from './check-favourites.guard';
import { MessageService } from './message.service';
import { UserSessionService } from './user-session.service';
import { makeHero } from '../../../testing/heroes';
import { FakeUserData, fakeApi, storeToken } from '../../../testing/fake-api';

describe('route guards', () => {
	const run = (guard: typeof authGuard, target = '/user/search') =>
		TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, { url: target } as RouterStateSnapshot));
	const url = (result: unknown) => TestBed.inject(Router).serializeUrl(result as UrlTree);
	const setup = (data: Partial<FakeUserData> = {}) =>
		TestBed.configureTestingModule({ providers: [provideRouter([]), ...fakeApi(data).providers] });

	beforeEach(() => sessionStorage.clear());

	it('authGuard lets a signed-in user through after loading their data', async () => {
		setup({ favourites: [makeHero(1, 'Batman')] });
		storeToken();
		expect(await run(authGuard)).toBe(true);
		expect(
			TestBed.inject(UserSessionService)
				.getFavourites()
				.map(hero => hero.name)
		).toEqual(['Batman']);
	});

	it('authGuard sends a guest to /login', async () => {
		setup();
		expect(url(await run(authGuard))).toBe('/login');
	});

	it('authGuard remembers the page a guest asked for', async () => {
		setup();
		expect(url(await run(authGuard, '/user/info/battles'))).toBe('/login?returnUrl=%2Fuser%2Finfo%2Fbattles');
	});

	it('guestGuard opens the login page for a guest and sends a signed-in user to the search', async () => {
		setup();
		expect(await run(guestGuard)).toBe(true);
		storeToken();
		expect(url(await run(guestGuard))).toBe('/user/search');
	});

	it('authGuard sends an expired session to /login', async () => {
		setup();
		storeToken(-1000);
		expect(url(await run(authGuard))).toBe('/login');
	});

	it('checkFavouritesGuard opens the battle when a hero is selected', async () => {
		setup({ favourites: [makeHero(1, 'Batman')], selectedHeroId: '1' });
		storeToken();
		expect(await run(checkFavouritesGuard)).toBe(true);
	});

	it('checkFavouritesGuard warns and sends to search when no hero is selected', async () => {
		setup({ favourites: [makeHero(1, 'Batman')] });
		storeToken();
		const warning = vi.spyOn(TestBed.inject(MessageService), 'warning');

		expect(url(await run(checkFavouritesGuard))).toBe('/user/search');
		expect(warning).toHaveBeenCalledWith('Pick a hero first: press "Select" on a card.');
	});
});
