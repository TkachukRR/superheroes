import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Hero } from '../interfaces';
import { environment } from '../../../environments/environment';

/** The SuperHero API through our backend, which adds the token and caches answers (ADR 0009). */
const API_URL = `${environment.apiBaseUrl}/api/heroes`;

export interface HeroesSuccessResponse {
	response: 'success';
	results: Hero[];
	'results-for': string;
}

export interface HeroesErrorResponse {
	response: 'error';
	error: string;
}

/**
 * The SuperHero API answers 200 with `response: "error"` both for a name or id it does not know and for a
 * rejected token; only the first means "nothing found", anything else is a server failure.
 */
export function isNotFound(response: HeroesErrorResponse): boolean {
	return /not found|invalid id/i.test(response.error ?? '');
}

@Injectable({ providedIn: 'root' })
export class HeroesService {
	private readonly http = inject(HttpClient);

	// Signals, so OnPush/zoneless views update when an HTTP response arrives.
	public readonly heroes = signal<Hero[]>([]);
	public readonly isSuccessfulSearch = signal(false);
	public readonly loading = signal(false);
	/** True when the last search got no answer from the server (not the same as "nothing found"). */
	public readonly searchFailed = signal(false);
	/** The last request, from the form or the on-screen keyboard, so "Try again" repeats exactly it. */
	private lastSearch: { name: string; onlyStartingWith?: string } = { name: '' };
	/** Numbers the searches; the answer to one replaced by a newer search is ignored. */
	private searchRequest = 0;
	public readonly recentSearches = signal<string[]>([]);

	public getByName(name: string) {
		return this.http.get<HeroesSuccessResponse | HeroesErrorResponse>(`${API_URL}/search/${encodeURIComponent(name)}`);
	}

	public getById(id: number) {
		return this.http.get<Hero | HeroesErrorResponse>(`${API_URL}/${id}`);
	}

	/**
	 * Searches heroes by name and stores the result.
	 * `onlyStartingWith` keeps heroes whose name starts with the given letter (on-screen keyboard).
	 * Resolves to `false` when nothing was found or the request failed (`searchFailed` tells which);
	 * a search replaced by a newer one resolves to `true` and changes nothing.
	 */
	public search(name: string, onlyStartingWith?: string): Promise<boolean> {
		const request = ++this.searchRequest;
		this.lastSearch = { name, onlyStartingWith };
		this.loading.set(true);
		this.searchFailed.set(false);

		return new Promise(resolve => {
			this.getByName(name).subscribe({
				next: response => {
					if (request !== this.searchRequest) {
						resolve(true);

						return;
					}
					this.loading.set(false);
					if (response.response === 'success') {
						const heroes = onlyStartingWith
							? response.results.filter(hero => hero.name.startsWith(onlyStartingWith))
							: response.results;
						this.heroes.set(heroes);
						this.isSuccessfulSearch.set(true);
						if (!onlyStartingWith) {
							this.addRecentSearch(response['results-for']);
						}
						resolve(true);

						return;
					}
					this.heroes.set([]);
					this.isSuccessfulSearch.set(false);
					this.searchFailed.set(!isNotFound(response));
					resolve(false);
				},
				error: () => {
					if (request !== this.searchRequest) {
						resolve(true);

						return;
					}
					this.loading.set(false);
					this.searchFailed.set(true);
					this.heroes.set([]);
					this.isSuccessfulSearch.set(false);
					resolve(false);
				}
			});
		});
	}

	public retryLastSearch(): Promise<boolean> {
		return this.search(this.lastSearch.name, this.lastSearch.onlyStartingWith);
	}

	/** The warning to show after a search that resolved to `false`. */
	public searchWarning(name: string = this.lastSearch.name): string {
		return this.searchFailed() ? 'The server did not answer. Try again in a minute.' : `No hero name contains "${name}".`;
	}

	/** The name searched last; empty after an on-screen keyboard search, which is by letter. */
	public lastSearchName(): string {
		return this.lastSearch.onlyStartingWith ? '' : this.lastSearch.name;
	}

	public getRecentSearches(): string[] {
		return this.recentSearches();
	}

	public addRecentSearch(recentSearch: string): void {
		this.recentSearches.update(searches => [...searches.filter(search => search !== recentSearch), recentSearch].slice(-5));
	}
}
