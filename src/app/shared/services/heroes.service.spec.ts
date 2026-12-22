import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HeroesService } from './heroes.service';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { authInterceptor } from './auth.interceptor';
import { environment } from '../../../environments/environment';
import { storeToken } from '../../../testing/fake-api';
import { Hero } from '../interfaces';
import { makeHero } from '../../../testing/heroes';

describe('HeroesService search', () => {
	let service: HeroesService;
	let http: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
		service = TestBed.inject(HeroesService);
		http = TestBed.inject(HttpTestingController);
	});

	afterEach(() => http.verify());

	const answer = (text: string, names: string[]) =>
		http
			.expectOne(request => request.url.endsWith(`/search/${text}`))
			.flush({ response: 'success', 'results-for': text, results: names.map((name, i) => makeHero(i + 1, name)) });
	const names = () => {
		const state = service.search();

		return state.status === 'found' ? state.heroes.map(hero => hero.name) : state.status;
	};

	it('stores the heroes, clears loading and remembers the search', async () => {
		const result = service.searchByName('bat');
		expect(names()).toBe('loading');

		http
			.expectOne(request => request.url.endsWith('/search/bat'))
			.flush({ response: 'success', 'results-for': 'bat', results: [makeHero(1, 'Batman'), makeHero(2, 'Batgirl')] });

		expect(await result).toBe(true);
		expect(names()).toEqual(['Batman', 'Batgirl']);
		expect(service.recentSearches()).toEqual(['bat']);
	});

	it('keyboard search keeps only names that start with the letter and is not remembered', async () => {
		const result = service.searchByLetter('B');
		http
			.expectOne(request => request.url.endsWith('/search/B'))
			.flush({ response: 'success', 'results-for': 'B', results: [makeHero(1, 'Batman'), makeHero(2, 'Abomination')] });

		expect(await result).toBe(true);
		expect(names()).toEqual(['Batman']);
		expect(service.recentSearches()).toEqual([]);
	});

	it('clears the heroes when the API answers with an error', async () => {
		const earlier = service.searchByName('bat');
		answer('bat', ['Batman']);
		await earlier;
		const result = service.searchByName('zzz');
		http
			.expectOne(request => request.url.endsWith('/search/zzz'))
			.flush({ response: 'error', error: 'character with given name not found' });

		expect(await result).toBe(false);
		expect(names()).toBe('not-found');
		expect(service.searchWarning()).toBe('No hero name contains "zzz".');
	});

	it('a SuperHero API error other than "not found" (e.g. a rejected token) is a server failure', async () => {
		const result = service.searchByName('bat');
		http.expectOne(request => request.url.endsWith('/search/bat')).flush({ response: 'error', error: 'access denied' });

		expect(await result).toBe(false);
		expect(names()).toBe('failed');
	});

	it('ignores the answer to a search that a newer one replaced', async () => {
		const first = service.searchByName('bat');
		const second = service.searchByName('sup');
		http
			.expectOne(request => request.url.endsWith('/search/sup'))
			.flush({
				response: 'success',
				'results-for': 'sup',
				results: [makeHero(2, 'Superman')]
			});
		http.expectOne(request => request.url.endsWith('/search/bat')).flush('', { status: 503, statusText: 'Service Unavailable' });

		expect(await second).toBe(true);
		expect(await first).toBe(true);
		expect(names()).toEqual(['Superman']);
	});

	it('clears the heroes when the request fails', async () => {
		const result = service.searchByName('bat');
		http.expectOne(request => request.url.endsWith('/search/bat')).flush('', { status: 500, statusText: 'Server Error' });

		expect(await result).toBe(false);
		expect(names()).toBe('failed');
		expect(service.searchWarning()).toBe('The server did not answer. Try again in a minute.');
	});

	it('remembers the last 5 found names, a repeated one at the end', async () => {
		for (const name of ['a', 'b', 'c', 'd', 'e', 'f', 'c']) {
			const result = service.searchByName(name);
			answer(name, [name]);
			await result;
		}

		expect(service.recentSearches()).toEqual(['b', 'd', 'e', 'f', 'c']);
	});

	it('loads one hero by id', () => {
		let name = '';
		service.getById(70).subscribe(hero => (name = (hero as Hero).name));
		http.expectOne(request => request.url.endsWith('/70')).flush(makeHero(70, 'Batman'));

		expect(name).toBe('Batman');
	});
});

describe('HeroesService through the backend', () => {
	beforeEach(() => {
		sessionStorage.clear();
		storeToken();
		TestBed.configureTestingModule({
			providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()]
		});
	});

	afterEach(() => TestBed.inject(HttpTestingController).verify());

	it('calls /api/heroes on our API with the JWT, never superheroapi.com with a token', () => {
		const service = TestBed.inject(HeroesService);
		const http = TestBed.inject(HttpTestingController);

		service.getByName('bat').subscribe();
		service.getById(70).subscribe();

		const search = http.expectOne(`${environment.apiBaseUrl}/api/heroes/search/bat`);
		const byId = http.expectOne(`${environment.apiBaseUrl}/api/heroes/70`);
		for (const request of [search, byId]) {
			expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
			expect(request.request.url).not.toContain('superheroapi');
		}
	});
});
