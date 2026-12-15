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

describe('HeroesService recent searches', () => {
	let service: HeroesService;

	beforeEach(() => {
		TestBed.configureTestingModule({
			imports: [],
			providers: [HeroesService, provideHttpClient(), provideHttpClientTesting()]
		});
		service = TestBed.inject(HeroesService);
	});

	it('appends new searches in order', () => {
		service.addRecentSearch('batman');
		service.addRecentSearch('superman');

		expect(service.getRecentSearches()).toEqual(['batman', 'superman']);
	});

	it('moves a repeated search to the end instead of duplicating it', () => {
		['batman', 'superman', 'flash'].forEach(search => service.addRecentSearch(search));
		service.addRecentSearch('batman');

		expect(service.getRecentSearches()).toEqual(['superman', 'flash', 'batman']);
	});

	it('keeps only the last 5 searches', () => {
		['a', 'b', 'c', 'd', 'e', 'f', 'g'].forEach(search => service.addRecentSearch(search));

		expect(service.getRecentSearches()).toEqual(['c', 'd', 'e', 'f', 'g']);
	});
});

describe('HeroesService search', () => {
	let service: HeroesService;
	let http: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
		service = TestBed.inject(HeroesService);
		http = TestBed.inject(HttpTestingController);
	});

	afterEach(() => http.verify());

	it('stores the heroes, clears loading and remembers the search', async () => {
		const result = service.search('bat');
		expect(service.loading()).toBe(true);

		http
			.expectOne(request => request.url.endsWith('/search/bat'))
			.flush({ response: 'success', 'results-for': 'bat', results: [makeHero(1, 'Batman'), makeHero(2, 'Batgirl')] });

		expect(await result).toBe(true);
		expect(service.loading()).toBe(false);
		expect(service.isSuccessfulSearch()).toBe(true);
		expect(service.heroes().map(hero => hero.name)).toEqual(['Batman', 'Batgirl']);
		expect(service.getRecentSearches()).toEqual(['bat']);
	});

	it('keyboard search keeps only names that start with the letter and is not remembered', async () => {
		const result = service.search('B', 'B');
		http
			.expectOne(request => request.url.endsWith('/search/B'))
			.flush({ response: 'success', 'results-for': 'B', results: [makeHero(1, 'Batman'), makeHero(2, 'Abomination')] });

		expect(await result).toBe(true);
		expect(service.heroes().map(hero => hero.name)).toEqual(['Batman']);
		expect(service.getRecentSearches()).toEqual([]);
	});

	it('clears the heroes when the API answers with an error', async () => {
		service.heroes.set([makeHero(1, 'Batman')]);
		const result = service.search('zzz');
		http
			.expectOne(request => request.url.endsWith('/search/zzz'))
			.flush({ response: 'error', error: 'character with given name not found' });

		expect(await result).toBe(false);
		expect(service.heroes()).toEqual([]);
		expect(service.isSuccessfulSearch()).toBe(false);
		expect(service.loading()).toBe(false);
		expect(service.searchFailed()).toBe(false);
		expect(service.searchWarning('zzz')).toBe('No hero name contains "zzz".');
	});

	it('a SuperHero API error other than "not found" (e.g. a rejected token) is a server failure', async () => {
		const result = service.search('bat');
		http.expectOne(request => request.url.endsWith('/search/bat')).flush({ response: 'error', error: 'access denied' });

		expect(await result).toBe(false);
		expect(service.searchFailed()).toBe(true);
	});

	it('ignores the answer to a search that a newer one replaced', async () => {
		const first = service.search('bat');
		const second = service.search('sup');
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
		expect(service.heroes().map(hero => hero.name)).toEqual(['Superman']);
		expect(service.searchFailed()).toBe(false);
	});

	it('clears the heroes when the request fails', async () => {
		const result = service.search('bat');
		http.expectOne(request => request.url.endsWith('/search/bat')).flush('', { status: 500, statusText: 'Server Error' });

		expect(await result).toBe(false);
		expect(service.loading()).toBe(false);
		expect(service.isSuccessfulSearch()).toBe(false);
		expect(service.searchFailed()).toBe(true);
		expect(service.searchWarning('bat')).toBe('The server did not answer. Try again in a minute.');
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
