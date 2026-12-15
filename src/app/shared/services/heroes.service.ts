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

@Injectable({ providedIn: 'root' })
export class HeroesService {
	private readonly http = inject(HttpClient);

	// Signals, so OnPush/zoneless views update when an HTTP response arrives.
	public readonly heroes = signal<Hero[]>([]);
	public readonly isSuccessfulSearch = signal(false);
	public readonly loading = signal(false);
	public readonly recentSearches = signal<string[]>([]);

	public getByName(name: string) {
		return this.http.get<HeroesSuccessResponse | HeroesErrorResponse>(`${API_URL}/search/${name}`);
	}

	public getById(id: number) {
		return this.http.get<Hero | HeroesErrorResponse>(`${API_URL}/${id}`);
	}

	/**
	 * Searches heroes by name and stores the result.
	 * `onlyStartingWith` keeps heroes whose name starts with the given letter (on-screen keyboard).
	 * Resolves to `false` when nothing was found.
	 */
	public search(name: string, onlyStartingWith?: string): Promise<boolean> {
		this.loading.set(true);

		return new Promise(resolve => {
			this.getByName(name).subscribe({
				next: response => {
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
					resolve(false);
				},
				error: () => {
					this.loading.set(false);
					this.heroes.set([]);
					this.isSuccessfulSearch.set(false);
					resolve(false);
				}
			});
		});
	}

	public getRecentSearches(): string[] {
		return this.recentSearches();
	}

	public addRecentSearch(recentSearch: string): void {
		this.recentSearches.update(searches => [...searches.filter(search => search !== recentSearch), recentSearch].slice(-5));
	}
}
