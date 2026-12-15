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
	const cards = () => [...element().querySelectorAll('app-hero-card .hero__name')].map(name => name.textContent?.trim());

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

		expect(warning).toHaveBeenCalled();
		expect(element().querySelector('.heroes__waiting')?.textContent).toContain('No results.');
	});

	it('shows a validation message for a name with spaces', async () => {
		const input = element().querySelector<HTMLInputElement>('#searchInput')!;
		input.value = 'bat man';
		input.dispatchEvent(new Event('input'));
		input.dispatchEvent(new Event('blur'));
		await fixture.whenStable();

		expect(element().querySelector('.search__validation')?.textContent).toContain('Without spaces allowed.');
		expect(element().querySelector<HTMLButtonElement>('.search__submit')!.disabled).toBe(true);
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
	});
});
