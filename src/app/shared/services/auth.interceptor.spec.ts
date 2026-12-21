import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { authInterceptor } from './auth.interceptor';
import { AUTH_URL, AuthService, ME_URL, TOKEN_KEY } from './auth.service';
import { MessageService } from './message.service';

describe('authInterceptor', () => {
	let client: HttpClient;
	let http: HttpTestingController;
	let navigate: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		sessionStorage.clear();
		sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: 'jwt-1', expiresAt: new Date(Date.now() + 60_000).toISOString() }));
		TestBed.configureTestingModule({
			providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()]
		});
		client = TestBed.inject(HttpClient);
		http = TestBed.inject(HttpTestingController);
		navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as never;
	});

	afterEach(() => http.verify());

	it('never sends the token to another host', () => {
		client.get('https://www.superheroapi.com/api.php/x/1').subscribe();
		expect(http.expectOne('https://www.superheroapi.com/api.php/x/1').request.headers.has('Authorization')).toBe(false);
	});

	it('sends the user to /login when the API rejects the token', () => {
		const warning = vi.spyOn(TestBed.inject(MessageService), 'warning');
		const failed = vi.fn();
		client.get(ME_URL).subscribe({ error: failed });
		http.expectOne(ME_URL).flush(null, { status: 401, statusText: 'Unauthorized' });

		expect(failed).toHaveBeenCalled();
		expect(TestBed.inject(AuthService).checkAuthenticated()).toBe(false);
		expect(warning).toHaveBeenCalledWith('Session expired, sign in again');
		expect(navigate).toHaveBeenCalledWith(['/login'], {});
	});

	it('remembers the open page and redirects once when several requests answer 401', () => {
		const url = vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/user/info/battles');
		client.get(ME_URL).subscribe({ error: () => undefined });
		client.get(`${ME_URL}/battles`).subscribe({ error: () => undefined });
		http.expectOne(ME_URL).flush(null, { status: 401, statusText: 'Unauthorized' });
		expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/user/info/battles' } });

		url.mockReturnValue('/login?returnUrl=%2Fuser%2Finfo%2Fbattles');
		http.expectOne(`${ME_URL}/battles`).flush(null, { status: 401, statusText: 'Unauthorized' });
		expect(navigate).toHaveBeenCalledTimes(1);
	});

	it('leaves a 401 from the login form to the login page', () => {
		client.post(`${AUTH_URL}/login`, {}).subscribe({ error: () => undefined });
		http.expectOne(`${AUTH_URL}/login`).flush(null, { status: 401, statusText: 'Unauthorized' });

		expect(navigate).not.toHaveBeenCalled();
		expect(TestBed.inject(AuthService).checkAuthenticated()).toBe(true);
	});

	it('does not sign out on other errors', () => {
		client.get(ME_URL).subscribe({ error: () => undefined });
		http.expectOne(ME_URL).flush(null, { status: 500, statusText: 'Server Error' });

		expect(navigate).not.toHaveBeenCalled();
	});
});
