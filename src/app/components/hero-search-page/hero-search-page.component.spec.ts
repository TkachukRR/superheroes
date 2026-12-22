import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { HeroSearchPageComponent } from './hero-search-page.component';
import { MessageService } from '../../shared/services/message.service';
import { makeHero } from '../../../testing/heroes';
import { fakeApi, signIn } from '../../../testing/fake-api';

describe('HeroSearchPageComponent', () => {
	let fixture: ComponentFixture<HeroSearchPageComponent>;
	let http: HttpTestingController;
	const element = () => fixture.nativeElement as HTMLElement;
	const search = (term: string) => http.expectOne(request => request.url.endsWith(`/search/${term}`));
	const found = (request: TestRequest, term: string, names: string[]) =>
		request.flush({ response: 'success', 'results-for': term, results: names.map((name, i) => makeHero(i + 1, name)) });
	const cards = () => [...element().querySelectorAll('app-hero-card .card__title')].map(name => name.textContent?.trim());

	beforeEach(async () => {
		sessionStorage.clear();
		TestBed.configureTestingModule({ providers: [...fakeApi().providers, provideRouter([])] });
		await signIn();
		http = TestBed.inject(HttpTestingController);
		fixture = TestBed.createComponent(HeroSearchPageComponent);
		fixture.detectChanges();
		expect(element().querySelector('.heroes__loading')).not.toBeNull();
		found(search('super'), 'super', ['Superman', 'Supergirl']);
		await fixture.whenStable();
	});

	afterEach(() => http.verify());

	it('shows heroes for "super" on open and remembers the search', () => {
		expect(cards()).toEqual(['Superman', 'Supergirl']);
		expect(element().querySelector('.search__resent')?.textContent?.trim()).toBe('super');
	});

	it('warns when nothing is found', async () => {
		const warning = vi.spyOn(TestBed.inject(MessageService), 'warning');
		fixture.componentInstance.searchForm.setValue({ searchInput: 'zzz' });
		element().querySelector('form')!.dispatchEvent(new Event('submit'));
		search('zzz').flush({ response: 'error', error: 'character with given name not found' });
		await fixture.whenStable();

		expect(warning).toHaveBeenCalledWith('No hero name contains "zzz".');
		expect(element().querySelector('.heroes__waiting')?.textContent).toContain('No results.');
		expect(element().querySelector('.heroes__retry')).toBeNull();
	});

	it('tells a server failure apart from "nothing found" and searches again on "Try again"', async () => {
		const warning = vi.spyOn(TestBed.inject(MessageService), 'warning');
		fixture.componentInstance.searchForm.setValue({ searchInput: 'bat' });
		element().querySelector('form')!.dispatchEvent(new Event('submit'));
		search('bat').flush('', { status: 503, statusText: 'Service Unavailable' });
		await fixture.whenStable();

		expect(warning).toHaveBeenCalledWith('The server did not answer. Try again in a minute.');
		expect(element().querySelector('.heroes__waiting')?.textContent).toContain('The server did not answer.');

		fixture.componentInstance.searchForm.reset();
		element().querySelector<HTMLButtonElement>('.heroes__retry')!.click();
		found(search('bat'), 'bat', ['Batman']);
		await fixture.whenStable();

		expect(cards()).toEqual(['Batman']);
	});

	const type = async (value: string) => {
		const input = element().querySelector<HTMLInputElement>('#searchInput')!;
		input.value = value;
		input.dispatchEvent(new Event('input'));
		input.dispatchEvent(new Event('blur'));
		await fixture.whenStable();
	};
	const validation = () => element().querySelector('.search__validation')?.textContent?.trim();
	const submit = () => element().querySelector<HTMLButtonElement>('.search__submit')!;

	it('searches names with spaces and hyphens', async () => {
		await type(' Jean-Luc Picard ');
		expect(validation()).toBe('');
		submit().click();
		found(search('Jean-Luc%20Picard'), 'Jean-Luc Picard', ['Jean-Luc Picard']);
		await fixture.whenStable();

		expect(cards()).toEqual(['Jean-Luc Picard']);
	});

	it('explains which characters a name can have', async () => {
		await type('bat/man');
		expect(validation()).toBe('Use letters, digits, spaces and hyphens.');
		expect(submit().disabled).toBe(true);
	});

	it('leaving the empty field shows no error, only a disabled search button', async () => {
		await type('');
		expect(validation()).toBe('');
		expect(submit().disabled).toBe(true);
	});

	it('repeats a recent search', async () => {
		element().querySelector<HTMLButtonElement>('.search__resent button')!.click();
		found(search('super'), 'super', ['Superboy']);
		await fixture.whenStable();

		expect(cards()).toEqual(['Superboy']);
	});

	it('the on-screen keyboard searches by the first letter', async () => {
		element().querySelector<HTMLButtonElement>('.search__keyboard')!.click();
		await fixture.whenStable();
		const keys = element().querySelectorAll<HTMLButtonElement>('.keyboard__button');
		expect(keys.length).toBe(26);

		keys[1].click();
		found(search('B'), 'B', ['Batman', 'Abomination']);
		await fixture.whenStable();

		expect(cards()).toEqual(['Batman']);
		expect(element().querySelector('.search__keyboard')?.textContent?.trim()).toBe('B');
		expect(element().querySelector('app-keyboard')).toBeNull();
	});

	it('"Try again" after a failed keyboard search repeats that letter search', async () => {
		element().querySelector<HTMLButtonElement>('.search__keyboard')!.click();
		await fixture.whenStable();
		element().querySelectorAll<HTMLButtonElement>('.keyboard__button')[1].click();
		search('B').flush('', { status: 503, statusText: 'Service Unavailable' });
		await fixture.whenStable();

		element().querySelector<HTMLButtonElement>('.heroes__retry')!.click();
		found(search('B'), 'B', ['Batman', 'Abomination']);
		await fixture.whenStable();

		expect(cards()).toEqual(['Batman']);
	});

	it('the keyboard warns when no name starts with the letter', async () => {
		const warning = vi.spyOn(TestBed.inject(MessageService), 'warning');
		element().querySelector<HTMLButtonElement>('.search__keyboard')!.click();
		await fixture.whenStable();
		element().querySelectorAll<HTMLButtonElement>('.keyboard__button')[16].click();
		search('Q').flush({ response: 'error', error: 'not found' });
		await fixture.whenStable();

		expect(warning).toHaveBeenCalled();
	});

	it('coming back to the page keeps the last results instead of searching "super" again', async () => {
		fixture.componentInstance.searchForm.setValue({ searchInput: 'bat' });
		element().querySelector('form')!.dispatchEvent(new Event('submit'));
		found(search('bat'), 'bat', ['Batman']);
		await fixture.whenStable();
		fixture.destroy();

		fixture = TestBed.createComponent(HeroSearchPageComponent);
		fixture.detectChanges();
		await fixture.whenStable();

		http.expectNone(request => request.url.includes('/search/'));
		expect(cards()).toEqual(['Batman']);
		expect(element().querySelector<HTMLInputElement>('#searchInput')!.value).toBe('bat');
	});
});
