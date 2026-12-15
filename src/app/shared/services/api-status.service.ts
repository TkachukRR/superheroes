import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { retry, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';

export type ApiStatus = 'checking' | 'waking' | 'ready' | 'unavailable';

/** A free server needs up to about a minute to wake up (ADR 0008). */
export const WARM_UP_TIMEOUT_MS = 90_000;
/** A warm server answers well within this; only then is the "waking up" line shown. */
export const WAKING_HINT_DELAY_MS = 1_500;
export const WARM_UP_RETRIES = 3;
export const WARM_UP_RETRY_DELAY_MS = 5_000;

/**
 * Wakes the API (and its database) as soon as the app starts and tells the views
 * whether it is ready, so a visitor sees why the first request is slow.
 */
@Injectable({ providedIn: 'root' })
export class ApiStatusService {
	private readonly http = inject(HttpClient);

	public readonly status = signal<ApiStatus>('checking');

	/** Fire-and-forget: does not block the app. */
	public warmUp(): void {
		this.status.set('checking');
		const hint = setTimeout(() => {
			if (this.status() === 'checking') {
				this.status.set('waking');
			}
		}, WAKING_HINT_DELAY_MS);

		this.http
			.get(`${environment.apiBaseUrl}/health/ready`)
			.pipe(timeout(WARM_UP_TIMEOUT_MS), retry({ count: WARM_UP_RETRIES, delay: WARM_UP_RETRY_DELAY_MS }))
			.subscribe({
				next: () => {
					clearTimeout(hint);
					this.status.set('ready');
				},
				error: () => {
					clearTimeout(hint);
					this.status.set('unavailable');
				}
			});
	}
}
