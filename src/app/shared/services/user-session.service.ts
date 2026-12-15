import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, firstValueFrom, forkJoin, timeout } from 'rxjs';
import { AvailablePowerup, Battle, Hero } from '../interfaces';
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

	/** Spends one power-up and drops it from the list when none are left. */
	/** Resolves to false when the API refused it (the state is reloaded then). */
	public usePowerup(powerName: string): Promise<boolean> {
		this.powerups.update(powerups =>
			powerups
				.map(powerup => (powerup.powerName === powerName ? { ...powerup, quantity: powerup.quantity - 1 } : powerup))
				.filter(powerup => powerup.quantity > 0)
		);

		return this.send(this.http.post(`${ME_URL}/powerups/use`, { powerName }));
	}

	public addPowerup(powerup: AvailablePowerup): Promise<boolean> {
		this.powerups.update(powerups =>
			powerups.some(same => same.powerName === powerup.powerName && same.title === powerup.title)
				? powerups.map(same =>
						same.powerName === powerup.powerName && same.title === powerup.title ? { ...same, quantity: same.quantity + 1 } : same
					)
				: [...powerups, { ...powerup, quantity: 1 }]
		);
		const { powerName, title, addPowerfull } = powerup;

		return this.send(this.http.post(`${ME_URL}/powerups`, { powerName, title, addPowerfull }));
	}

	public addBattle(hero: Hero, opponentName: string, win: boolean): Promise<boolean> {
		const battle: Battle = {
			id: 0,
			heroId: hero.id,
			heroName: hero.name,
			opponentName,
			win,
			foughtAt: new Date().toISOString()
		};
		this.battles.update(battles => [battle, ...battles]);

		return this.send(this.http.post(`${ME_URL}/battles`, { heroId: hero.id, heroName: hero.name, opponentName, win }));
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
	 * The reload waits for the other changes still on their way (e.g. a battle's rewards), so the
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
