import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, catchError, firstValueFrom, of, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { MessageService } from './message.service';
import { WARM_UP_TIMEOUT_MS } from './api-status.service';

/** What the API answers on register, login and demo (ADR 0007). */
export interface AuthToken {
	token: string;
	expiresAt: string;
}

/** The signed-in user as `GET /api/me` returns it. */
export interface Me {
	id: number;
	email: string;
	name: string;
	selectedHeroId: string | null;
	xp: number;
	wins: number;
	level: number;
	nextLevelXp: number;
}

/** sessionStorage key: the token is dropped when the tab closes (ADR 0007). */
export const TOKEN_KEY = 'auth';
export const AUTH_URL = `${environment.apiBaseUrl}/api/auth`;
export const ME_URL = `${environment.apiBaseUrl}/api/me`;
/** Logout is best effort: after this the token is dropped locally anyway. */
export const LOGOUT_TIMEOUT_MS = 5_000;

/**
 * Signs in against the API and keeps the JWT in sessionStorage.
 * The auth interceptor adds it to every API request.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
	private readonly http = inject(HttpClient);
	private readonly router = inject(Router);
	private readonly message = inject(MessageService);

	public login(email: string, password: string): Promise<Me> {
		return this.signIn(this.http.post<AuthToken>(`${AUTH_URL}/login`, { email, password }));
	}

	public register(email: string, password: string, name: string): Promise<Me> {
		return this.signIn(this.http.post<AuthToken>(`${AUTH_URL}/register`, { email, password, name }));
	}

	/** The shared demo account: no password, the API just returns a token (ADR 0007). */
	public demo(): Promise<Me> {
		return this.signIn(this.http.post<AuthToken>(`${AUTH_URL}/demo`, {}));
	}

	/** Revokes the token on the server (best effort), forgets it here and opens the login page. */
	public async logout(): Promise<void> {
		if (this.token()) {
			// Bounded: a server that never answers must not keep the user signed in here.
			await firstValueFrom(
				this.http.post(`${AUTH_URL}/logout`, {}).pipe(
					timeout(LOGOUT_TIMEOUT_MS),
					catchError(() => of(null))
				)
			);
		}
		this.clear();
		await this.router.navigate(['/login']);
	}

	/** The JWT while it is valid, otherwise null. */
	public token(): string | null {
		return this.checkAuthenticated() ? readToken()!.token : null;
	}

	public checkAuthenticated(): boolean {
		// Read on every call: sessionStorage is the only copy, so nothing here can go stale.
		const session = readToken();
		if (!session) {
			return false;
		}
		if (new Date(session.expiresAt).getTime() <= Date.now()) {
			this.clear();
			this.message.warning('Session expired, sign in again');

			return false;
		}

		return true;
	}

	/** Forgets the token without calling the API (e.g. after a 401). */
	public clear(): void {
		sessionStorage.removeItem(TOKEN_KEY);
	}

	private async signIn(request: Observable<AuthToken>): Promise<Me> {
		// The first request after idle may wait for the free server to wake up (ADR 0008).
		const token = await firstValueFrom(request.pipe(timeout(WARM_UP_TIMEOUT_MS)));
		sessionStorage.setItem(TOKEN_KEY, JSON.stringify(token));

		try {
			return await firstValueFrom(this.http.get<Me>(ME_URL).pipe(timeout(WARM_UP_TIMEOUT_MS)));
		} catch (error) {
			// Without the profile the sign-in is not complete: do not leave a half-signed-in token behind.
			this.clear();
			throw error;
		}
	}
}

function readToken(): AuthToken | null {
	try {
		const token = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null') as AuthToken | null;

		return token?.token && token.expiresAt ? token : null;
	} catch {
		return null;
	}
}
