import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { HOME_URL, returnTo } from './login-redirect';
import { UserSessionService } from './user-session.service';

/**
 * Lets signed-in users through once their data is loaded from the API; sends everyone else to /login,
 * which opens the requested page after sign-in.
 * Used as canActivate and canActivateChild.
 */
export const authGuard: CanActivateFn = async (_route, state) => {
	if (!inject(AuthService).checkAuthenticated()) {
		return inject(Router).createUrlTree(['/login'], returnTo(state.url));
	}
	await inject(UserSessionService).ensureLoaded();

	return true;
};

/** Keeps signed-in users off the login page (e.g. the browser's Back after sign-in). */
export const guestGuard: CanActivateFn = () => !inject(AuthService).checkAuthenticated() || inject(Router).parseUrl(HOME_URL);
