import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Lets signed-in users through, sends everyone else to /login. Used as canActivate and canActivateChild. */
export const authGuard: CanActivateFn = () =>
	inject(AuthService).checkAuthenticated() || inject(Router).createUrlTree(['/login']);
