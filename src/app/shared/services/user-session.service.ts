import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, firstValueFrom, forkJoin, timeout } from 'rxjs';
import { AvailablePowerup, Battle, ChosenPowerups, FightResult, Hero } from '../interfaces';
import { POWERUP_BONUS } from '../power-stats';
import { AuthService, ME_URL, Me } from './auth.service';
import { MessageService } from './message.service';
import { WARM_UP_TIMEOUT_MS } from './api-status.service';

/** Keys of the old browser-only user store; `registeredUsers` held plain-text passwords. */
export const LEGACY_STORAGE_KEYS = ['registeredUsers', 'session'];

/** Removes what the old browser-only login left in localStorage. Runs once on app start. */
export function forgetLegacyUserStore(): void {
	LEGACY_STORAGE_KEYS.forEach(key => localStorage.removeItem(key));
}

/**
 * The signed-in user's favourites, selected hero, power-ups and battle history, stored by the API.
 * The state lives in signals and is replaced immutably, so every OnPush view that reads it
 * (e.g. all hero cards on the page) re-renders when it changes. Changes are shown at once and
 * sent to the API; if the API refuses one, it resolves to false and the state is loaded again from the server.
 */
@Injectable({ providedIn: 'root' })
export class UserSessionService {
	private readonly http = inject(HttpClient);
	private readonly auth = inject(AuthService);
	private readonly message = inject(MessageService);

	private readonly me = signal<Me | null>(null);
	private readonly favouriteHeroes = signal<Hero[]>([]);
	private readonly availablePowerups = signal<AvailablePowerup[]>([]);
	private readonly battleHistory = signal<Battle[]>([]);

	public readonly favourites = this.favouriteHeroes.asReadonly();
	public readonly powerups = this.availablePowerups.asReadonly();
	/** The newest battle first. */
	public readonly battles = this.battleHistory.asReadonly();
	public readonly selectedHeroId = computed(() => this.me()?.selectedHeroId ?? undefined);
	/** Level and XP for the header; undefined until the user is loaded. */
	public readonly progress = computed(() => {
		const me = this.me();

		return me ? { level: me.level, xp: me.xp, nextLevelXp: me.nextLevelXp } : undefined;
	});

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

	/** Loads the state again, for example after the API refused a change. */
	public reload(): Promise<void> {
		this.loading = null;

		return this.ensureLoaded();
	}

	/** The token of the user whose data is shown. */
	public currentToken(): string | null {
		return this.loadedFor;
	}

	public isFavourite(heroId: string): boolean {
		return this.favourites().some(hero => hero.id === heroId);
	}

	public isSelected(heroId: string): boolean {
		return this.selectedHeroId() === heroId;
	}

	public addToFavourites(hero: Hero): Promise<boolean> {
		this.favouriteHeroes.update(heroes => [...heroes, hero]);

		return this.send(this.http.post(`${ME_URL}/favourites`, hero));
	}

	public removeFromFavourites(id: string): Promise<boolean> {
		this.favouriteHeroes.update(heroes => heroes.filter(hero => hero.id !== id));
		// The API also clears the selection when the selected hero is removed.
		this.me.update(me => (me?.selectedHeroId === id ? { ...me, selectedHeroId: null } : me));

		return this.send(this.http.delete(`${ME_URL}/favourites/${id}`));
	}

	/**
	 * Only a favourite can be selected, so a hero that is not one is added first.
	 * The selection shows at once; if the API refuses the favourite, the reload puts the real one back.
	 */
	public async selectHero(hero: Hero): Promise<boolean> {
		const isFavourite = this.isFavourite(hero.id);
		this.me.update(me => (me ? { ...me, selectedHeroId: hero.id } : me));
		if (!isFavourite && !(await this.addToFavourites(hero))) {
			return false;
		}

		return this.send(this.http.put(`${ME_URL}/selected-hero`, { heroId: hero.id }));
	}

	/** Shows what a fight changed: XP, history and power-ups, as the server decided. */
	public applyFight(result: FightResult, spent: ChosenPowerups): void {
		const { xp, level, nextLevelXp, battle, rewards } = result;
		this.me.update(me => (me ? { ...me, xp, level, nextLevelXp, wins: me.wins + (battle.win ? 1 : 0) } : me));
		this.battleHistory.update(battles => [battle, ...battles]);
		this.availablePowerups.update(powerups => {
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
		this.favouriteHeroes.set([]);
		this.availablePowerups.set([]);
		this.battleHistory.set([]);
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
		this.favouriteHeroes.set(data.favourites);
		this.availablePowerups.set(data.powerups);
		this.battleHistory.set(data.battles);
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
			await this.reload();

			return false;
		} finally {
			this.sending.delete(sending);
		}
	}
}
