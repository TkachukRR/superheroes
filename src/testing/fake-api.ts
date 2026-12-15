import { HttpInterceptorFn, HttpResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, defer, of, switchMap, take, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { AvailablePowerup, Battle, Hero } from '../app/shared/interfaces';
import { authInterceptor } from '../app/shared/services/auth.interceptor';
import { ME_URL, TOKEN_KEY } from '../app/shared/services/auth.service';
import { UserSessionService } from '../app/shared/services/user-session.service';

export interface FakeUserData {
	selectedHeroId: string | null;
	favourites: Hero[];
	powerups: AvailablePowerup[];
	battles: Battle[];
}

/**
 * An in-memory stand-in for the `/api/me/*` endpoints, as an HTTP interceptor.
 * Every other request (e.g. the SuperHero API) goes on to HttpTestingController.
 * `state` is what the server has stored; `failNext` makes the next change fail with 500;
 * while `hold` is set, `/api/me/*` requests wait until it emits (a slow server).
 */
export function fakeApi(data: Partial<FakeUserData> = {}) {
	const state: FakeUserData = { selectedHeroId: null, favourites: [], powerups: [], battles: [], ...data };
	const api = { state, failNext: false, hold: null as Subject<void> | null, providers: [] as unknown[] };
	const ok = (body: unknown = null, status = 200) => of(new HttpResponse({ body, status }));

	const interceptor: HttpInterceptorFn = (request, next) => {
		if (!request.url.startsWith(ME_URL)) {
			return next(request);
		}
		const respond = defer(() => handle(request));

		return api.hold
			? api.hold.pipe(
					take(1),
					switchMap(() => respond)
				)
			: respond;
	};

	const handle = (request: Parameters<HttpInterceptorFn>[0]): Observable<HttpResponse<unknown>> => {
		const path = request.url.slice(ME_URL.length);
		const body = request.body as Record<string, unknown>;
		if (request.method !== 'GET' && api.failNext) {
			api.failNext = false;

			return throwError(() => new HttpErrorResponse({ status: 500, url: request.url }));
		}
		switch (`${request.method} ${path.replace(/\/\d+$/, '/:id')}`) {
			case 'GET ':
				return ok({ id: 1, email: 'demo@example.com', name: 'demo', selectedHeroId: state.selectedHeroId });
			case 'GET /favourites':
				return ok(state.favourites);
			case 'GET /powerups':
				return ok(state.powerups);
			case 'GET /battles':
				return ok(state.battles);
			case 'POST /favourites':
				state.favourites = [...state.favourites, body as unknown as Hero];

				return ok(body, 201);
			case 'DELETE /favourites/:id': {
				const id = path.split('/').pop();
				state.favourites = state.favourites.filter(hero => hero.id !== id);
				state.selectedHeroId = state.selectedHeroId === id ? null : state.selectedHeroId;

				return ok(null, 204);
			}
			case 'PUT /selected-hero':
				state.selectedHeroId = body['heroId'] as string;

				return ok(null, 204);
			case 'POST /powerups': {
				const same = state.powerups.find(p => p.powerName === body['powerName'] && p.title === body['title']);
				state.powerups = same
					? state.powerups.map(p => (p === same ? { ...p, quantity: p.quantity + 1 } : p))
					: [...state.powerups, { ...(body as unknown as AvailablePowerup), quantity: 1 }];

				return ok();
			}
			case 'POST /powerups/use':
				state.powerups = state.powerups
					.map(p => (p.powerName === body['powerName'] ? { ...p, quantity: p.quantity - 1 } : p))
					.filter(p => p.quantity > 0);

				return ok();
			case 'POST /battles':
				state.battles = [
					{ id: state.battles.length + 1, foughtAt: new Date().toISOString(), ...body } as Battle,
					...state.battles
				];

				return ok(null, 201);
			default:
				return throwError(() => new HttpErrorResponse({ status: 404, url: request.url }));
		}
	};

	api.providers = [provideHttpClient(withInterceptors([authInterceptor, interceptor])), provideHttpClientTesting()];

	return api;
}

/** Stores a JWT the way the login page does (the fake API accepts any). */
export function storeToken(expiresInMs = 3600_000, token = 'test-token'): void {
	sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token, expiresAt: new Date(Date.now() + expiresInMs).toISOString() }));
}

/** Signs in and loads the user's data from the fake API, as the route guard does. Call after configureTestingModule. */
export async function signIn(): Promise<void> {
	storeToken();
	await TestBed.inject(UserSessionService).ensureLoaded();
}

export function makeBattle(heroId: string, heroName: string, opponentName: string, win: boolean, foughtAt: string): Battle {
	return { id: 0, heroId, heroName, opponentName, win, foughtAt };
}
