import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, firstValueFrom, map, of } from 'rxjs';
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

/** What the search page shows. `failed` means no answer from the server, which is not the same as `not-found`. */
export type SearchState =
	{ status: 'idle' | 'loading' | 'not-found' | 'failed' } | { status: 'found'; heroes: Hero[]; resultsFor: string };

/** A search by name, or by the first letter from the on-screen keyboard. */
interface SearchQuery {
	text: string;
	byLetter: boolean;
}

const MAX_RECENT_SEARCHES = 5;

@Injectable({ providedIn: 'root' })
export class HeroesService {
	private readonly http = inject(HttpClient);

	private readonly searchState = signal<SearchState>({ status: 'idle' });
	public readonly search = this.searchState.asReadonly();
	private readonly recent = signal<string[]>([]);
	/** The last names that were found, the newest at the end. */
	public readonly recentSearches = this.recent.asReadonly();

	/** The last query: "Try again" repeats it, and answers to earlier ones are ignored. */
	private lastQuery: SearchQuery = { text: '', byLetter: false };

	public getByName(name: string): Observable<HeroesSuccessResponse | HeroesErrorResponse> {
		return this.http.get<HeroesSuccessResponse | HeroesErrorResponse>(`${API_URL}/search/${encodeURIComponent(name)}`);
	}

	public getById(id: number): Observable<Hero | HeroesErrorResponse> {
		return this.http.get<Hero | HeroesErrorResponse>(`${API_URL}/${id}`);
	}

	/**
	 * Resolves to `false` when nothing was found or the request failed; `search` tells which.
	 * A search replaced by a newer one resolves to `true` and changes nothing.
	 */
	public searchByName(name: string): Promise<boolean> {
		return this.run({ text: name, byLetter: false });
	}

	/** Finds the heroes whose name starts with the letter. Resolves like `searchByName`. */
	public searchByLetter(letter: string): Promise<boolean> {
		return this.run({ text: letter, byLetter: true });
	}

	public retryLastSearch(): Promise<boolean> {
		return this.run({ ...this.lastQuery });
	}

	/** The warning to show after a search that resolved to `false`. */
	public searchWarning(): string {
		return this.search().status === 'failed'
			? 'The server did not answer. Try again in a minute.'
			: `No hero name contains "${this.lastQuery.text}".`;
	}

	/** The name searched last; empty after a search by letter. */
	public lastSearchName(): string {
		return this.lastQuery.byLetter ? '' : this.lastQuery.text;
	}

	private run(query: SearchQuery): Promise<boolean> {
		this.lastQuery = query;
		this.searchState.set({ status: 'loading' });

		return firstValueFrom(
			this.getByName(query.text).pipe(
				map(response => toSearchState(response, query)),
				catchError(() => of<SearchState>({ status: 'failed' })),
				map(state => {
					if (query !== this.lastQuery) {
						return true;
					}
					this.searchState.set(state);
					if (state.status !== 'found') {
						return false;
					}
					if (!query.byLetter) {
						this.remember(state.resultsFor);
					}

					return true;
				})
			)
		);
	}

	private remember(name: string): void {
		this.recent.update(names => [...names.filter(other => other !== name), name].slice(-MAX_RECENT_SEARCHES));
	}
}

function toSearchState(response: HeroesSuccessResponse | HeroesErrorResponse, { text, byLetter }: SearchQuery): SearchState {
	if (response.response !== 'success') {
		return { status: isNotFound(response) ? 'not-found' : 'failed' };
	}
	const heroes = byLetter ? response.results.filter(hero => hero.name.startsWith(text)) : response.results;

	return { status: 'found', heroes, resultsFor: response['results-for'] };
}
