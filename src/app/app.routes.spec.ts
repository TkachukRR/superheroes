import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { AppComponent } from './app.component';
import { HeaderComponent } from './components/header/header.component';
import { AuthService } from './shared/services/auth.service';
import { makeHero } from '../testing/heroes';
import { FakeUserData, fakeApi, signIn, storeToken } from '../testing/fake-api';
import { environment } from '../environments/environment';

describe('app routes', () => {
	const setup = (data: Partial<FakeUserData> = {}) =>
		TestBed.configureTestingModule({ providers: [provideRouter(routes), ...fakeApi(data).providers] });

	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
	});

	it('sends a guest to the login page', async () => {
		setup();
		const harness = await RouterTestingHarness.create();
		await harness.navigateByUrl('/user/info/heroes');
		expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Fuser%2Finfo%2Fheroes');
		expect(harness.routeNativeElement?.querySelector('.login__header')?.textContent).toBe('Sign in');
	});

	it('opens the user pages for a signed-in user and logs out', async () => {
		setup();
		storeToken();
		const harness = await RouterTestingHarness.create();
		const http = TestBed.inject(HttpTestingController);

		for (const page of ['heroes', 'battles', 'powerups']) {
			await harness.navigateByUrl(`/user/info/${page}`);
			expect(harness.routeNativeElement?.querySelector('.information__list')).not.toBeNull();
		}

		await harness.navigateByUrl('/user/search');
		http.expectOne(request => request.url.endsWith('/search/super'));
		const header = TestBed.createComponent(HeaderComponent);
		await TestBed.inject(Router).navigateByUrl('/user/info');
		expect(TestBed.inject(Router).url).toBe('/user/info/heroes');
		await header.whenStable();
		(header.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.nav__logout')!.click();
		const logout = http.expectOne(`${environment.apiBaseUrl}/api/auth/logout`);
		expect(logout.request.headers.get('Authorization')).toBe('Bearer test-token');
		logout.flush(null, { status: 204, statusText: 'No Content' });
		await harness.fixture.whenStable();

		expect(TestBed.inject(AuthService).checkAuthenticated()).toBe(false);
		expect(TestBed.inject(Router).url).toBe('/login');
		expect(localStorage.length).toBe(0);
	});

	it('opens the search instead of an empty /user page or the login form of a signed-in user', async () => {
		setup();
		storeToken();
		const harness = await RouterTestingHarness.create();
		for (const url of ['/user', '/login']) {
			await harness.navigateByUrl(url);
			expect(TestBed.inject(Router).url).toBe('/user/search');
		}
	});

	it('after logout no protected page opens by URL', async () => {
		setup({ favourites: [makeHero(1, 'Batman')], selectedHeroId: '1' });
		storeToken();
		const harness = await RouterTestingHarness.create();
		await harness.navigateByUrl('/user/info/heroes');
		TestBed.inject(AuthService).clear();

		for (const url of [
			'/user/info/battles',
			'/user/info/powerups',
			'/user/info/heroes',
			'/user/search',
			'/battle',
			'/hero-info/Batman'
		]) {
			await harness.navigateByUrl(url);
			expect(TestBed.inject(Router).url).toMatch(/^\/login/);
		}
	});
});

describe('AppComponent', () => {
	it('renders the header with the menu and the toast area', async () => {
		TestBed.configureTestingModule({ providers: [provideRouter([]), ...fakeApi({ xp: 120 }).providers] });
		await signIn();
		const fixture = TestBed.createComponent(AppComponent);
		await TestBed.inject(Router).navigateByUrl('/');
		await fixture.whenStable();
		const element = fixture.nativeElement as HTMLElement;

		expect(element.querySelector('.title__link')?.textContent).toBe('Super Heroes');
		expect([...element.querySelectorAll('.nav a')].map(link => link.getAttribute('href'))).toEqual([
			'/user/search',
			'/user/info',
			'/battle',
			'/leaderboard'
		]);
		expect(element.querySelector('.level')?.textContent?.trim()).toBe('Level 2 · 120 / 300 XP');
		// Level 2 runs from 100 to 300 XP, so 120 XP is a tenth of it.
		expect(element.querySelector<HTMLElement>('.level__fill')?.style.width).toBe('10%');
		expect(element.querySelector('app-main-layout router-outlet')).not.toBeNull();
		expect(element.querySelector('app-message-window')).not.toBeNull();
	});

	it('a guest on the leaderboard gets a menu with sign-in and no level', async () => {
		sessionStorage.clear();
		TestBed.configureTestingModule({ providers: [provideRouter([{ path: 'leaderboard', children: [] }])] });
		const fixture = TestBed.createComponent(AppComponent);
		await TestBed.inject(Router).navigateByUrl('/leaderboard');
		await fixture.whenStable();
		const element = fixture.nativeElement as HTMLElement;

		expect([...element.querySelectorAll('.nav a')].map(link => link.getAttribute('href'))).toEqual(['/leaderboard', '/login']);
		expect(element.querySelector('.level')).toBeNull();
		expect(element.querySelector('.nav__logout')).toBeNull();
	});

	it('hides the menu on the login page', async () => {
		TestBed.configureTestingModule({ providers: [provideRouter([{ path: 'login', children: [] }])] });
		const fixture = TestBed.createComponent(AppComponent);
		await TestBed.inject(Router).navigateByUrl('/login');
		await fixture.whenStable();

		expect((fixture.nativeElement as HTMLElement).querySelector('.nav')).toBeNull();
	});
});
