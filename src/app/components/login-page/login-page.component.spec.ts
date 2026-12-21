import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { LoginPageComponent } from './login-page.component';
import { AUTH_URL, ME_URL } from '../../shared/services/auth.service';

const TOKEN = { token: 'jwt-1', expiresAt: new Date(Date.now() + 3600_000).toISOString() };

describe('LoginPageComponent', () => {
	let http: HttpTestingController;
	let navigate: ReturnType<typeof vi.fn>;

	const setup = () => {
		const fixture = TestBed.createComponent(LoginPageComponent);
		fixture.detectChanges();
		const element = fixture.nativeElement as HTMLElement;
		const type = (id: string, value: string) => {
			const input = element.querySelector<HTMLInputElement>(`#${id}`)!;
			input.value = value;
			input.dispatchEvent(new Event('input'));
			input.dispatchEvent(new Event('blur'));
		};
		const submit = async () => {
			element.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
			await fixture.whenStable();
		};
		const settle = async () => {
			for (let i = 0; i < 5; i++) {
				await Promise.resolve();
			}
			await fixture.whenStable();
		};

		return { fixture, element, type, submit, settle };
	};

	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
		http = TestBed.inject(HttpTestingController);
		navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true) as never;
	});

	afterEach(() => http.verify());

	it('does not register or sign in anyone by itself', async () => {
		const { fixture } = setup();
		await fixture.whenStable();
		http.expectNone(() => true);
		expect(localStorage.length).toBe(0);
		expect(navigate).not.toHaveBeenCalled();
	});

	it('checks the email and password before calling the API', async () => {
		const { element, type, submit } = setup();
		type('email', 'not-an-email');
		await submit();

		expect(element.querySelector('#email-error')?.textContent).toContain('Enter a valid email address.');
		expect(element.querySelector('#password-error')?.textContent).toContain('Enter your password.');
		http.expectNone(`${AUTH_URL}/login`);
	});

	it('accepts an ordinary address such as user@gmail.com', async () => {
		const { type, submit } = setup();
		type('email', 'user@gmail.com');
		type('password', 'password1');
		await submit();

		expect(http.expectOne(`${AUTH_URL}/login`).request.body).toEqual({ email: 'user@gmail.com', password: 'password1' });
	});

	it('says "Please wait…" on the button while the server answers', async () => {
		const { element, type, submit } = setup();
		type('email', 'user@gmail.com');
		type('password', 'password1');
		await submit();

		const button = element.querySelector<HTMLButtonElement>('button[type="submit"]')!;
		expect(button.textContent?.trim()).toBe('Please wait…');
		expect(button.disabled).toBe(true);
		http.expectOne(`${AUTH_URL}/login`);
	});

	it('signs in, loads the user and opens the search page', async () => {
		const { type, submit, settle } = setup();
		type('email', 'hero@gmail.com');
		type('password', 'password1');
		await submit();

		http.expectOne(`${AUTH_URL}/login`).flush(TOKEN);
		await settle();
		http.expectOne(ME_URL).flush({ id: 7, email: 'hero@gmail.com', name: 'hero', selectedHeroId: null });
		await settle();

		expect(localStorage.length).toBe(0);
		expect(navigate).toHaveBeenCalledWith('/user/search', { replaceUrl: true });
	});

	it('shows the API message for a wrong password', async () => {
		const { element, type, submit, settle } = setup();
		type('email', 'hero@gmail.com');
		type('password', 'wrong-password');
		await submit();

		http
			.expectOne(`${AUTH_URL}/login`)
			.flush({ detail: 'Wrong email or password.' }, { status: 401, statusText: 'Unauthorized' });
		await settle();

		expect(element.querySelector('[role="alert"]')?.textContent).toBe('Wrong email or password.');
		expect(element.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
		expect(navigate).not.toHaveBeenCalled();
	});

	it('registers with a name and shows API validation errors next to the inputs', async () => {
		const { element, fixture, type, submit, settle } = setup();
		element.querySelector<HTMLButtonElement>('.login__switch-button')!.click();
		await fixture.whenStable();
		expect(element.querySelector('.login__header')?.textContent).toBe('Create an account');

		type('email', 'new@gmail.com');
		type('password', 'short');
		await submit();
		expect(element.querySelector('#password-error')?.textContent).toContain('At least 8 characters.');
		http.expectNone(`${AUTH_URL}/register`);

		type('password', 'password1');
		type('name', ' New ');
		await submit();
		const register = http.expectOne(`${AUTH_URL}/register`);
		expect(register.request.body).toEqual({ email: 'new@gmail.com', password: 'password1', name: 'New' });
		register.flush(
			{ errors: { email: ['Enter a valid email address.'], name: ['Too long.'] } },
			{ status: 400, statusText: 'Bad Request' }
		);
		await settle();

		expect(element.querySelector('#name-error')?.textContent).toContain('Too long.');
		expect(element.querySelector('#email-error')?.textContent).toContain('Enter a valid email address.');
	});

	it('shows that the email is taken', async () => {
		const { element, fixture, type, submit, settle } = setup();
		fixture.componentInstance.toggleMode();
		type('email', 'taken@gmail.com');
		type('password', 'password1');
		await submit();

		http
			.expectOne(`${AUTH_URL}/register`)
			.flush({ detail: 'This email is already registered.' }, { status: 409, statusText: 'Conflict' });
		await settle();

		expect(element.querySelector('[role="alert"]')?.textContent).toBe('This email is already registered.');
	});

	it('explains the rate limit and an unreachable server', async () => {
		const { element, type, submit, settle } = setup();
		type('email', 'hero@gmail.com');
		type('password', 'password1');

		await submit();
		http.expectOne(`${AUTH_URL}/login`).flush(null, { status: 429, statusText: 'Too Many Requests' });
		await settle();
		expect(element.querySelector('[role="alert"]')?.textContent).toContain('Too many attempts');

		await submit();
		http.expectOne(`${AUTH_URL}/login`).error(new ProgressEvent('error'));
		await settle();
		expect(element.querySelector('[role="alert"]')?.textContent).toContain('The server is not responding');
	});

	it('opens the demo account without a password', async () => {
		const { element, fixture, settle } = setup();
		element.querySelector<HTMLButtonElement>('.login__demo')!.click();
		await fixture.whenStable();

		http.expectOne(`${AUTH_URL}/demo`).flush(TOKEN);
		await settle();
		http.expectOne(ME_URL).flush({ id: 1, email: 'demo@superheroes.local', name: 'Demo', selectedHeroId: null });
		await settle();

		expect(navigate).toHaveBeenCalledWith('/user/search', { replaceUrl: true });
	});
});
