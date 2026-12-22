import { HttpInterceptorFn, HttpResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, Subject, defer, of, switchMap, take, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { AvailablePowerup, Battle, FightResult, Hero, PendingBattle } from '../app/shared/interfaces';
import { authInterceptor } from '../app/shared/services/auth.interceptor';
import { ME_URL, TOKEN_KEY } from '../app/shared/services/auth.service';
import { BATTLES_URL } from '../app/shared/services/battle.service';
import { UserSessionService } from '../app/shared/services/user-session.service';
import { makeHero } from './heroes';

export interface FakeUserData {
	selectedHeroId: string | null;
	favourites: Hero[];
	powerups: AvailablePowerup[];
	battles: Battle[];
	xp: number;
}

/** What the server decides for the next fight. */
export interface FakeOutcome {
	outcome: 'win' | 'draw' | 'lost';
	rewards?: FightResult['rewards'];
}

const levelOf = (xp: number) => (xp >= 100 ? { level: 2, nextLevelXp: 300 } : { level: 1, nextLevelXp: 100 });

/**
 * An in-memory stand-in for the `/api/me/*` and `/api/battles` endpoints, as an HTTP interceptor.
 * Every other request (e.g. the SuperHero API) goes on to HttpTestingController.
 * `state` is what the server has stored; `failNext` makes the next change fail with 500;
 * while `hold` is set, requests wait until it emits (a slow server).
 */
export function fakeApi(data: Partial<FakeUserData> = {}) {
	const state: FakeUserData = { selectedHeroId: null, favourites: [], powerups: [], battles: [], xp: 0, ...data };
	const api = {
		state,
		failNext: false,
		hold: null as Subject<void> | null,
		providers: [] as unknown[],
		/** The opponents of the next battles. */
		opponents: [] as Hero[],
		next: { outcome: 'win' } as FakeOutcome,
		pending: null as PendingBattle | null,
		lastBattleId: 0
	};
	const ok = (body: unknown = null, status = 200) => of(new HttpResponse({ body, status }));

	const interceptor: HttpInterceptorFn = (request, next) => {
		if (!request.url.startsWith(ME_URL) && !request.url.startsWith(BATTLES_URL)) {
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
		const body = request.body as Record<string, unknown>;
		if (request.method !== 'GET' && api.failNext) {
			api.failNext = false;

			return throwError(() => new HttpErrorResponse({ status: 500, url: request.url }));
		}
		if (request.url === BATTLES_URL) {
			api.pending ??= { id: ++api.lastBattleId, opponent: api.opponents.shift() ?? makeHero(5, 'Joker') };

			return ok(api.pending);
		}
		if (request.url.startsWith(BATTLES_URL)) {
			return fight(request.url, body);
		}
		const path = request.url.slice(ME_URL.length);
		switch (`${request.method} ${path.replace(/\/\d+$/, '/:id')}`) {
			case 'GET ':
				return ok({
					id: 1,
					email: 'demo@example.com',
					name: 'demo',
					selectedHeroId: state.selectedHeroId,
					xp: state.xp,
					wins: 0,
					...levelOf(state.xp)
				});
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
			default:
				return throwError(() => new HttpErrorResponse({ status: 404, url: request.url }));
		}
	};

	/** Like the API: 409 for a battle that is over, 400 for power-ups the user does not have. */
	const fight = (url: string, body: Record<string, unknown>) => {
		const { pending } = api;
		if (!pending || url !== `${BATTLES_URL}/${pending.id}/fight`) {
			return throwError(() => new HttpErrorResponse({ status: 409, url }));
		}
		const spent = body['powerups'] as Record<string, number>;
		const has = (name: string) => state.powerups.find(powerup => powerup.powerName === name)?.quantity ?? 0;
		if (Object.entries(spent).some(([name, count]) => count > has(name))) {
			return throwError(() => new HttpErrorResponse({ status: 400, url }));
		}
		const { outcome, rewards = [] } = api.next;
		const xp = { win: 30, draw: 15, lost: 10 }[outcome];
		api.pending = null;
		state.xp += xp;
		state.powerups = state.powerups
			.map(powerup => ({ ...powerup, quantity: powerup.quantity - (spent[powerup.powerName] ?? 0) }))
			.filter(powerup => powerup.quantity > 0);
		const battle: Battle = {
			id: pending.id,
			heroId: String(body['heroId']),
			heroName: state.favourites.find(hero => hero.id === body['heroId'])?.name ?? '',
			opponentId: pending.opponent.id,
			opponentName: pending.opponent.name,
			win: outcome === 'win',
			draw: outcome === 'draw',
			xp,
			foughtAt: new Date().toISOString()
		};
		state.battles = [battle, ...state.battles];

		return ok({ battle, heroTotal: 310, opponentTotal: 300, rewards, xp: state.xp, ...levelOf(state.xp) } satisfies FightResult);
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
	return { id: 0, heroId, heroName, opponentId: null, opponentName, win, draw: false, xp: 0, foughtAt };
}

/** Lets answered requests run their promise callbacks, then renders the result. */
export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
	await new Promise(resolve => setTimeout(resolve));
	await fixture.whenStable();
}
