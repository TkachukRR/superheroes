import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { authInterceptor } from './shared/services/auth.interceptor';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { AppComponent } from './app.component';
import { AuthService } from './shared/services/auth.service';
import { makeHero, makeUser, signIn } from '../testing/heroes';
import { environment } from '../environments/environment';

describe('app routes', () => {
	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		TestBed.configureTestingModule({
			providers: [provideRouter(routes), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()]
		});
	});

	it('sends a guest to the login page', async () => {
		const harness = await RouterTestingHarness.create();
		await harness.navigateByUrl('/user/info/heroes');
		expect(TestBed.inject(Router).url).toBe('/login');
		expect(harness.routeNativeElement?.querySelector('.login__header')?.textContent).toBe('Sign in');
	});

	it('opens the user pages for a signed-in user and logs out', async () => {
		signIn(makeUser());
		const harness = await RouterTestingHarness.create();
		const http = TestBed.inject(HttpTestingController);

		for (const page of ['heroes', 'battles', 'powerups']) {
			await harness.navigateByUrl(`/user/info/${page}`);
			expect(harness.routeNativeElement?.querySelector('.information__list')).not.toBeNull();
		}

		await harness.navigateByUrl('/user/search');
		http.expectOne(request => request.url.endsWith('/search/super'));
		(harness.routeNativeElement as HTMLElement).querySelector<HTMLButtonElement>('.user__logout')!.click();
		const logout = http.expectOne(`${environment.apiBaseUrl}/api/auth/logout`);
		expect(logout.request.headers.get('Authorization')).toBe('Bearer test-token');
		logout.flush(null, { status: 204, statusText: 'No Content' });
		await harness.fixture.whenStable();

		expect(TestBed.inject(AuthService).checkAuthenticated()).toBe(false);
		expect(TestBed.inject(Router).url).toBe('/login');
	});

	it('after logout no protected page opens by URL', async () => {
		signIn(makeUser({ favourites: [makeHero(1, 'Batman')] }));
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
			expect(TestBed.inject(Router).url).toBe('/login');
		}
	});
});

describe('AppComponent', () => {
	it('renders the header with the battle link and the toast area', async () => {
		TestBed.configureTestingModule({ providers: [provideRouter([])] });
		const fixture = TestBed.createComponent(AppComponent);
		await fixture.whenStable();
		const element = fixture.nativeElement as HTMLElement;

		expect(element.querySelector('.title__link')?.textContent).toBe('Super Heroes');
		expect(element.querySelector('.button__battle')?.getAttribute('href')).toBe('/battle');
		expect(element.querySelector('app-main-layout router-outlet')).not.toBeNull();
		expect(element.querySelector('app-message-window')).not.toBeNull();
	});
});
