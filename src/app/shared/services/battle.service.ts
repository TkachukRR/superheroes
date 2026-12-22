import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ChosenPowerups, FightResult, PendingBattle } from '../interfaces';
import { WARM_UP_TIMEOUT_MS } from './api-status.service';
import { UserSessionService } from './user-session.service';

export const BATTLES_URL = `${environment.apiBaseUrl}/api/battles`;

/** Battles are picked and decided by the server (ADR 0010); this service only asks for them. */
@Injectable({ providedIn: 'root' })
export class BattleService {
	private readonly http = inject(HttpClient);
	private readonly session = inject(UserSessionService);

	/** Applies the last fight to the user's data; set until `showHeldFight`. */
	private heldFight: (() => void) | null = null;

	/** The opponent waiting for this user, or a new one; picked by the server. */
	public start(): Promise<PendingBattle> {
		return firstValueFrom(this.http.post<PendingBattle>(BATTLES_URL, {}).pipe(timeout(WARM_UP_TIMEOUT_MS)));
	}

	/**
	 * Fights the waiting battle on the server. What it changed (history, power-ups, XP) waits for
	 * `showHeldFight`, so the XP in the header does not give the result away during the countdown.
	 * If the request fails, it is unknown what the server stored, so the data is loaded again.
	 */
	public async fight(battleId: number, heroId: string, powerups: ChosenPowerups): Promise<FightResult> {
		const token = this.session.currentToken();
		try {
			const result = await firstValueFrom(
				this.http.post<FightResult>(`${BATTLES_URL}/${battleId}/fight`, { heroId, powerups }).pipe(timeout(WARM_UP_TIMEOUT_MS))
			);
			this.heldFight = () => {
				// Another user may have signed in meanwhile.
				if (token === this.session.currentToken()) {
					this.session.applyFight(result, powerups);
				}
			};

			return result;
		} catch (error) {
			// After a 401 there is no user to load: the interceptor has opened the login page.
			if (!(error instanceof HttpErrorResponse && error.status === 401)) {
				await this.session.reload();
			}
			throw error;
		}
	}

	/** Shows what the last held fight changed; does nothing when there is none. */
	public showHeldFight(): void {
		this.heldFight?.();
		this.heldFight = null;
	}
}
