import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { NgClass } from '@angular/common';
import { AuthService, Me } from '../../shared/services/auth.service';
import { LocalStorageService } from '../../shared/services/localStorage.service';
import { MessageService } from '../../shared/services/message.service';
import { UserSessionService } from '../../shared/services/user-session.service';

/** The API's rules (ADR 0007): ordinary email syntax, 8–128 characters of password, a name up to 50. */
export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_NAME_LENGTH = 50;

type Field = 'email' | 'password' | 'name';

/** ProblemDetails from the API: `detail` for one message, `errors` keyed by field for validation. */
interface Problem {
	detail?: string;
	title?: string;
	errors?: Partial<Record<Field, string[]>>;
}

@Component({
	selector: 'app-login-page',
	imports: [ReactiveFormsModule, NgClass],
	templateUrl: './login-page.component.html',
	styleUrls: ['./login-page.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoginPageComponent {
	private readonly auth = inject(AuthService);
	private readonly router = inject(Router);
	private readonly message = inject(MessageService);
	private readonly storage = inject(LocalStorageService);
	private readonly session = inject(UserSessionService);

	public readonly mode = signal<'login' | 'register'>('login');
	public readonly submitting = signal(false);
	/** An error from the API that belongs to the whole form (wrong password, email taken, server down). */
	public readonly formError = signal('');
	/** Validation errors from the API, shown next to their inputs. */
	public readonly serverErrors = signal<Partial<Record<Field, string>>>({});

	public readonly loginForm = new FormGroup({
		email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(EMAIL_PATTERN)] }),
		password: new FormControl('', {
			nonNullable: true,
			validators: [Validators.required, Validators.maxLength(MAX_PASSWORD_LENGTH)]
		}),
		name: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(MAX_NAME_LENGTH)] })
	});

	public readonly minPasswordLength = MIN_PASSWORD_LENGTH;
	public readonly maxNameLength = MAX_NAME_LENGTH;

	public toggleMode(): void {
		this.mode.update(mode => (mode === 'login' ? 'register' : 'login'));
		// The minimum length is a registration rule; an existing password is checked by the server.
		const password = this.loginForm.controls.password;
		password.setValidators(
			this.mode() === 'register'
				? [Validators.required, Validators.minLength(MIN_PASSWORD_LENGTH), Validators.maxLength(MAX_PASSWORD_LENGTH)]
				: [Validators.required, Validators.maxLength(MAX_PASSWORD_LENGTH)]
		);
		password.updateValueAndValidity();
		this.formError.set('');
		this.serverErrors.set({});
	}

	public submit(): void {
		if (this.loginForm.invalid) {
			this.loginForm.markAllAsTouched();

			return;
		}
		const { email, password, name } = this.loginForm.getRawValue();
		void this.run(() =>
			this.mode() === 'login' ? this.auth.login(email, password) : this.auth.register(email, password, name.trim())
		);
	}

	public tryDemo(): void {
		void this.run(() => this.auth.demo());
	}

	public invalid(field: Field): boolean {
		const control = this.loginForm.controls[field];

		return (control.invalid && control.touched) || !!this.serverErrors()[field];
	}

	private async run(signIn: () => Promise<Me>): Promise<void> {
		this.submitting.set(true);
		this.formError.set('');
		this.serverErrors.set({});
		try {
			const me = await signIn();
			this.session.setActiveUser(this.storage.startSession(me));
			this.message.success(`Welcome, ${me.name}`);
			await this.router.navigate(['/user', 'search']);
		} catch (error) {
			this.showError(error);
		} finally {
			this.submitting.set(false);
		}
	}

	private showError(error: unknown): void {
		if (!(error instanceof HttpErrorResponse)) {
			this.formError.set('The server is not responding. Try again in a minute.');

			return;
		}
		const problem = (error.error ?? {}) as Problem;
		if (error.status === 400 && problem.errors) {
			this.serverErrors.set({
				email: problem.errors.email?.[0],
				password: problem.errors.password?.[0],
				name: problem.errors.name?.[0]
			});

			return;
		}
		if (error.status === 429) {
			this.formError.set('Too many attempts. Wait a minute and try again.');

			return;
		}
		if (error.status === 401 || error.status === 409) {
			this.formError.set(problem.detail ?? problem.title ?? 'Sign in failed.');

			return;
		}
		this.formError.set('The server is not responding. Try again in a minute.');
	}
}
