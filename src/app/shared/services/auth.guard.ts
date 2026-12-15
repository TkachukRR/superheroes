import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { UserSessionService } from './user-session.service';

/**
 * Lets signed-in users through once their data is loaded from the API; sends everyone else to /login.
 * Used as canActivate and canActivateChild.
 */
export const authGuard: CanActivateFn = async () => {
	if (!inject(AuthService).checkAuthenticated()) {
		return inject(Router).createUrlTree(['/login']);
	}
	await inject(UserSessionService).ensureLoaded();

	return true;
};
