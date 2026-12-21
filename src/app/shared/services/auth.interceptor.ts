import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AUTH_URL, AuthService } from './auth.service';
import { returnTo } from './login-redirect';
import { MessageService } from './message.service';

/**
 * Adds `Authorization: Bearer <JWT>` to requests to our API (never to other hosts)
 * and sends the user to /login when the API answers 401 (expired or revoked token).
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
	if (!request.url.startsWith(`${environment.apiBaseUrl}/`)) {
		return next(request);
	}

	const auth = inject(AuthService);
	const router = inject(Router);
	const message = inject(MessageService);
	const token = auth.token();
	const authorized = token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request;
	// A 401 from login means a wrong password, not an expired session: the login page shows it.
	const isSignIn = request.url.startsWith(`${AUTH_URL}/`) && !request.url.endsWith('/logout');

	return next(authorized).pipe(
		catchError((error: unknown) => {
			if (error instanceof HttpErrorResponse && error.status === 401 && !isSignIn && token) {
				auth.clear();
				message.warning('Session expired, sign in again');
				// The page being opened, or the open one. Parallel requests can all answer 401: one redirect is enough.
				const url = router.currentNavigation()?.extractedUrl.toString() ?? router.url;
				if (!url.startsWith('/login')) {
					void router.navigate(['/login'], returnTo(url));
				}
			}

			return throwError(() => error);
		})
	);
};
