import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AUTH_URL, AuthService, LOGOUT_TIMEOUT_MS, ME_URL, TOKEN_KEY } from './auth.service';
import { authInterceptor } from './auth.interceptor';
import { MessageService } from './message.service';
import { WARM_UP_TIMEOUT_MS } from './api-status.service';

const ME = { id: 7, email: 'hero@gmail.com', name: 'hero', selectedHeroId: null };
const inOneHour = () => new Date(Date.now() + 3600_000).toISOString();

describe('AuthService', () => {
	let auth: AuthService;
	let http: HttpTestingController;
	let navigate: ReturnType<typeof vi.fn>;

	const create = () => {
		TestBed.configureTestingModule({
			providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()]
		});
		auth = TestBed.inject(AuthService);
		http = TestBed.inject(HttpTestingController);
		navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as never;
	};

	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
	});
	afterEach(() => {
		http.verify();
		vi.useRealTimers();
	});

	it('is not authenticated without a token', () => {
		create();
		expect(auth.checkAuthenticated()).toBe(false);
		expect(auth.token()).toBeNull();
	});

	it('ignores a broken token in sessionStorage', () => {
		sessionStorage.setItem(TOKEN_KEY, '{not json');
		create();
		expect(auth.checkAuthenticated()).toBe(false);
	});

	it('login stores the JWT in sessionStorage, sends it as Bearer and returns /api/me', async () => {
		create();
		const signedIn = auth.login('hero@gmail.com', 'password1');

		const login = http.expectOne(`${AUTH_URL}/login`);
		expect(login.request.method).toBe('POST');
		expect(login.request.body).toEqual({ email: 'hero@gmail.com', password: 'password1' });
		expect(login.request.headers.has('Authorization')).toBe(false);
		login.flush({ token: 'jwt-1', expiresAt: inOneHour() });
		await Promise.resolve();

		const me = http.expectOne(ME_URL);
		expect(me.request.headers.get('Authorization')).toBe('Bearer jwt-1');
		me.flush(ME);

		expect(await signedIn).toEqual(ME);
		expect(JSON.parse(sessionStorage.getItem(TOKEN_KEY)!).token).toBe('jwt-1');
		expect(localStorage.length).toBe(0);
		expect(auth.checkAuthenticated()).toBe(true);
	});

	it('register and demo call their endpoints', async () => {
		create();
		const registered = auth.register('new@gmail.com', 'password1', 'New');
		const register = http.expectOne(`${AUTH_URL}/register`);
		expect(register.request.body).toEqual({ email: 'new@gmail.com', password: 'password1', name: 'New' });
		register.flush({ token: 'jwt-2', expiresAt: inOneHour() });
		await Promise.resolve();
		http.expectOne(ME_URL).flush(ME);
		await registered;

		const demo = auth.demo();
		http.expectOne(`${AUTH_URL}/demo`).flush({ token: 'jwt-3', expiresAt: inOneHour() });
		await Promise.resolve();
		http.expectOne(ME_URL).flush({ ...ME, email: 'demo@superheroes.local' });
		expect((await demo).email).toBe('demo@superheroes.local');
		expect(auth.token()).toBe('jwt-3');
	});

	it('rejects with the HTTP error on a wrong password and stays signed out', async () => {
		create();
		const signedIn = auth.login('hero@gmail.com', 'wrong-pass');
		http
			.expectOne(`${AUTH_URL}/login`)
			.flush({ detail: 'Wrong email or password.' }, { status: 401, statusText: 'Unauthorized' });

		await expect(signedIn).rejects.toMatchObject({ status: 401 });
		expect(auth.checkAuthenticated()).toBe(false);
		expect(navigate).not.toHaveBeenCalled();
	});

	it('waits for a cold server, but not forever', async () => {
		vi.useFakeTimers();
		create();
		const signedIn = auth.login('hero@gmail.com', 'password1');
		const request = http.expectOne(`${AUTH_URL}/login`);
		vi.advanceTimersByTime(WARM_UP_TIMEOUT_MS);

		await expect(signedIn).rejects.toMatchObject({ name: 'TimeoutError' });
		expect(request.cancelled).toBe(true);
	});

	it('logout revokes the token on the server, forgets it and opens /login', async () => {
		sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: 'jwt-1', expiresAt: inOneHour() }));
		create();
		const loggedOut = auth.logout();

		const logout = http.expectOne(`${AUTH_URL}/logout`);
		expect(logout.request.headers.get('Authorization')).toBe('Bearer jwt-1');
		logout.flush(null, { status: 204, statusText: 'No Content' });
		await loggedOut;

		expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull();
		expect(auth.checkAuthenticated()).toBe(false);
		expect(navigate).toHaveBeenCalledWith(['/login']);
	});

	it('logout still signs out locally when the server is unreachable', async () => {
		sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: 'jwt-1', expiresAt: inOneHour() }));
		create();
		const loggedOut = auth.logout();
		http.expectOne(`${AUTH_URL}/logout`).error(new ProgressEvent('error'));
		await loggedOut;

		expect(auth.checkAuthenticated()).toBe(false);
		expect(navigate).toHaveBeenCalledWith(['/login']);
	});

	it('does not keep the token when the profile cannot be loaded', async () => {
		create();
		const signedIn = auth.login('hero@gmail.com', 'password1');
		http.expectOne(`${AUTH_URL}/login`).flush({ token: 'jwt-1', expiresAt: inOneHour() });
		await Promise.resolve();
		http.expectOne(ME_URL).flush(null, { status: 500, statusText: 'Server Error' });

		await expect(signedIn).rejects.toMatchObject({ status: 500 });
		expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull();
		expect(auth.checkAuthenticated()).toBe(false);
	});

	it('logout does not wait forever for a server that never answers', async () => {
		vi.useFakeTimers();
		sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: 'jwt-1', expiresAt: inOneHour() }));
		create();
		const loggedOut = auth.logout();
		const request = http.expectOne(`${AUTH_URL}/logout`);
		await vi.advanceTimersByTimeAsync(LOGOUT_TIMEOUT_MS);
		await loggedOut;

		expect(request.cancelled).toBe(true);
		expect(auth.checkAuthenticated()).toBe(false);
		expect(navigate).toHaveBeenCalledWith(['/login']);
	});

	it('logout without a token only opens /login', async () => {
		create();
		await auth.logout();
		expect(navigate).toHaveBeenCalledWith(['/login']);
	});

	it('an expired token signs the user out with a warning', () => {
		sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: 'old', expiresAt: new Date(Date.now() - 1000).toISOString() }));
		create();
		const warning = vi.spyOn(TestBed.inject(MessageService), 'warning');

		expect(auth.checkAuthenticated()).toBe(false);
		expect(warning).toHaveBeenCalledWith('Session expired, sign in again');
		expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull();
	});
});
