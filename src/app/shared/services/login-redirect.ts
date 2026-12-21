import { NavigationExtras } from '@angular/router';

/** The page a sign-in opens when nothing else was asked for. */
export const HOME_URL = '/user/search';

/** Extras for a redirect to /login that remember the page the visitor wanted, so sign-in opens it. */
export function returnTo(url: string): NavigationExtras {
	return url === HOME_URL || url === '/' ? {} : { queryParams: { returnUrl: url } };
}
