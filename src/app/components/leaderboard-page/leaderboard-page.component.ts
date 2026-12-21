import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../shared/services/auth.service';
import { UserSessionService } from '../../shared/services/user-session.service';
import { WARM_UP_TIMEOUT_MS } from '../../shared/services/api-status.service';

export const LEADERBOARD_URL = `${environment.apiBaseUrl}/api/leaderboard`;

export interface Leader {
	name: string;
	level: number;
	xp: number;
	wins: number;
}

/** The ten best players. Public: it opens without signing in. */
@Component({
	selector: 'app-leaderboard-page',
	templateUrl: './leaderboard-page.component.html',
	styleUrls: ['./leaderboard-page.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class LeaderboardPageComponent {
	private readonly http = inject(HttpClient);

	/** Undefined while loading, null when the server did not answer. */
	public readonly leaders = signal<Leader[] | null | undefined>(undefined);

	constructor() {
		// No guard loads the user here, but the header shows a signed-in user's level.
		if (inject(AuthService).checkAuthenticated()) {
			void inject(UserSessionService).ensureLoaded();
		}
		void this.load();
	}

	public async load(): Promise<void> {
		this.leaders.set(undefined);
		try {
			this.leaders.set(await firstValueFrom(this.http.get<Leader[]>(LEADERBOARD_URL).pipe(timeout(WARM_UP_TIMEOUT_MS))));
		} catch {
			this.leaders.set(null);
		}
	}
}
