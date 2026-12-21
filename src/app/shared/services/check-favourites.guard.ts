import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { UserSessionService } from './user-session.service';
import { MessageService } from './message.service';

/** Opens the battle page only when a hero has been chosen. */
export const checkFavouritesGuard: CanActivateFn = async () => {
	const session = inject(UserSessionService);
	const message = inject(MessageService);
	const router = inject(Router);
	await session.ensureLoaded();
	if (session.getSelectedHero()) {
		return true;
	}
	message.warning('Pick a hero first: press "Select" on a card.');

	return router.createUrlTree(['/user', 'search']);
};
