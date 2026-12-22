import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, firstValueFrom, forkJoin, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AvailablePowerup, Battle, FightResult, Hero, PendingBattle } from '../interfaces';
import { PowerStat } from '../powerups.enums';
import { POWERUP_BONUS } from '../power-stats';
import { AuthService, ME_URL, Me } from './auth.service';
import { MessageService } from './message.service';
import { WARM_UP_TIMEOUT_MS } from './api-status.service';

export const BATTLES_URL = `${environment.apiBaseUrl}/api/battles`;

/** Keys of the old browser-only user store; `registeredUsers` held plain-text passwords. */
export const LEGACY_STORAGE_KEYS = ['registeredUsers', 'session'];

/** Removes what the old browser-only login left in localStorage. Runs once on app start. */
export function forgetLegacyUserStore(): void {
	LEGACY_STORAGE_KEYS.forEach(key => localStorage.removeItem(key));
}

/**
 * The signed-in user's favourites, selected hero, power-ups and battle history, stored by the API.
 * Every change resolves to false when the API refused it.
 * The state lives in signals and is replaced immutably, so every OnPush view that reads it
 * (e.g. all hero cards on the page) re-renders when it changes. Changes are shown at once and
 * sent to the API; if the API refuses one, the state is loaded again from the server.
 */
@Injectable({ providedIn: 'root' })
export class UserSessionService {
	private readonly http = inject(HttpClient);
	private readonly auth = inject(AuthService);
	private readonly message = inject(MessageService);

	private readonly me = signal<Me | null>(null);
	private readonly favourites = signal<Hero[]>([]);
	private readonly powerups = signal<AvailablePowerup[]>([]);
	private readonly battles = signal<Battle[]>([]);

	/** Level and XP for the header; undefined until the user is loaded. */
	public readonly progress = computed(() => {
		const me = this.me();

		return me ? { level: me.level, xp: me.xp, nextLevelXp: me.nextLevelXp } : undefined;
	});

	/** Applies the last fight; set while its result is held back (see `fight`). */
	private heldFight: (() => void) | null = null;

	/** The token the state was loaded with, so another sign-in loads the new user's data. */
	private loadedFor: string | null = null;
	private loading: Promise<void> | null = null;
	/** Changes sent to the API and not answered yet. */
	private readonly sending = new Set<Promise<unknown>>();

	/** Loads the user's data once per sign-in. Route guards await it. */
	public ensureLoaded(): Promise<void> {
		const token = this.auth.token();
		if (token !== this.loadedFor || !this.loading) {
			if (token !== this.loadedFor) {
				// Another sign-in: never show the previous user's data, even if this load fails.
				this.reset();
			}
			this.loadedFor = token;
			const loading: Promise<void> = this.load(token).catch(() => {
				// A failed load of an account that is no longer signed in is not this user's problem.
				if (this.loading === loading) {
					this.loading = null;
					this.message.warning('Could not load your heroes. Try again in a minute.');
				}
			});
			this.loading = loading;
		}

		return this.loading;
	}

	public getSelectedHero(): string | undefined {
		return this.me()?.selectedHeroId ?? undefined;
	}

	public getFavourites(): Hero[] {
		return this.favourites();
	}

	public getPowerups(): AvailablePowerup[] {
		return this.powerups();
	}

	public getBattles(): Battle[] {
		return this.battles();
	}

	public addToFavourites(hero: Hero): Promise<boolean> {
		this.favourites.update(heroes => [...heroes, hero]);

		return this.send(this.http.post(`${ME_URL}/favourites`, hero));
	}

	public removeFromFavourites(id: string): Promise<boolean> {
		this.favourites.update(heroes => heroes.filter(hero => hero.id !== id));
		// The API also clears the selection when the selected hero is removed.
		this.me.update(me => (me?.selectedHeroId === id ? { ...me, selectedHeroId: null } : me));

		return this.send(this.http.delete(`${ME_URL}/favourites/${id}`));
	}

	/**
	 * Only a favourite can be selected, so a hero that is not one is added first.
	 * The selection shows at once; if the API refuses the favourite, the reload puts the real one back.
	 */
	public async selectHero(hero: Hero): Promise<boolean> {
		const isFavourite = this.favourites().some(favourite => favourite.id === hero.id);
		this.me.update(me => (me ? { ...me, selectedHeroId: hero.id } : me));
		if (!isFavourite && !(await this.addToFavourites(hero))) {
			return false;
		}

		return this.send(this.http.put(`${ME_URL}/selected-hero`, { heroId: hero.id }));
	}

	/** The opponent waiting for this user, or a new one; picked by the server. */
	public startBattle(): Promise<PendingBattle> {
		return firstValueFrom(this.http.post<PendingBattle>(BATTLES_URL, {}).pipe(timeout(WARM_UP_TIMEOUT_MS)));
	}

	/**
	 * Fights the waiting battle on the server and shows what it changed: history, power-ups, XP.
	 * If the request fails, it is unknown what the server stored, so the data is loaded again.
	 * With `hold` the changes wait for `showHeldFight`, so the XP in the header does not give the result away.
	 */
	public async fight(
		battleId: number,
		heroId: string,
		powerups: Partial<Record<PowerStat, number>>,
		hold = false
	): Promise<FightResult> {
		const token = this.loadedFor;
		try {
			const result = await firstValueFrom(
				this.http.post<FightResult>(`${BATTLES_URL}/${battleId}/fight`, { heroId, powerups }).pipe(timeout(WARM_UP_TIMEOUT_MS))
			);
			this.heldFight = () => {
				if (token === this.loadedFor) {
					this.applyFight(result, powerups);
				}
			};
			if (!hold) {
				this.showHeldFight();
			}

			return result;
		} catch (error) {
			// After a 401 there is no user to load: the interceptor has opened the login page.
			if (!(error instanceof HttpErrorResponse && error.status === 401)) {
				this.loading = null;
				await this.ensureLoaded();
			}
			throw error;
		}
	}

	/** Shows what the last held fight changed; does nothing when there is none. */
	public showHeldFight(): void {
		this.heldFight?.();
		this.heldFight = null;
	}

	private applyFight(result: FightResult, spent: Partial<Record<PowerStat, number>>): void {
		const { xp, level, nextLevelXp, battle, rewards } = result;
		this.me.update(me => (me ? { ...me, xp, level, nextLevelXp, wins: me.wins + (battle.win ? 1 : 0) } : me));
		this.battles.update(battles => [battle, ...battles]);
		this.powerups.update(powerups => {
			const left = powerups.map(powerup => ({ ...powerup, quantity: powerup.quantity - (spent[powerup.powerName] ?? 0) }));
			for (const { powerName, title } of rewards) {
				const same = left.find(powerup => powerup.powerName === powerName);
				if (same) {
					same.quantity++;
				} else {
					left.push({ powerName, title, addPowerfull: POWERUP_BONUS, quantity: 1 });
				}
			}

			return left.filter(powerup => powerup.quantity > 0);
		});
	}

	private reset(): void {
		this.me.set(null);
		this.favourites.set([]);
		this.powerups.set([]);
		this.battles.set([]);
	}

	/** Applies the response only if `token` is still the signed-in one, so a slow load of a previous account is dropped. */
	private async load(token: string | null): Promise<void> {
		const data = await firstValueFrom(
			forkJoin({
				me: this.http.get<Me>(ME_URL),
				favourites: this.http.get<Hero[]>(`${ME_URL}/favourites`),
				powerups: this.http.get<AvailablePowerup[]>(`${ME_URL}/powerups`),
				battles: this.http.get<Battle[]>(`${ME_URL}/battles`)
			}).pipe(timeout(WARM_UP_TIMEOUT_MS))
		);
		if (token !== this.loadedFor) {
			return;
		}
		this.me.set(data.me);
		this.favourites.set(data.favourites);
		this.powerups.set(data.powerups);
		this.battles.set(data.battles);
	}

	/**
	 * Sends a change; if the API refuses it, warns, reloads the real state and resolves to false.
	 * The reload waits for the other changes still on their way, so the
	 * ones the API stores are in the reloaded state.
	 */
	private async send(request: Observable<unknown>): Promise<boolean> {
		const sending = firstValueFrom(request);
		this.sending.add(sending);
		try {
			await sending;

			return true;
		} catch {
			this.sending.delete(sending);
			await Promise.allSettled([...this.sending]);
			this.message.warning('Could not save the change. Reloaded your data.');
			this.loading = null;
			await this.ensureLoaded();

			return false;
		} finally {
			this.sending.delete(sending);
		}
	}
}
