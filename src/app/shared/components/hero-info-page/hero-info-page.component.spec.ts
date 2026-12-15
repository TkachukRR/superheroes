import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { HeroInfoPageComponent } from './hero-info-page.component';
import { makeHero } from '../../../../testing/heroes';

describe('HeroInfoPageComponent', () => {
	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([]),
				{ provide: ActivatedRoute, useValue: { params: of({ heroName: 'Iron_Man' }) } }
			]
		});
	});

	it('loads the hero named in the URL and shows its details', async () => {
		const fixture = TestBed.createComponent(HeroInfoPageComponent);
		fixture.detectChanges();
		expect(fixture.nativeElement.querySelector('.hero')).toBeNull();

		TestBed.inject(HttpTestingController)
			.expectOne(request => request.url.endsWith('/search/Iron_Man'))
			.flush({ response: 'success', 'results-for': 'Iron_Man', results: [makeHero(346, 'Iron Man', 85)] });
		await fixture.whenStable();

		const text = (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ');
		expect(text).toContain('Iron Man');
		expect(text).toContain('Combat: 85');
		expect(text).toContain('Publisher: Marvel');
	});

	it('shows a spinner while loading', () => {
		const fixture = TestBed.createComponent(HeroInfoPageComponent);
		fixture.detectChanges();

		expect(fixture.nativeElement.querySelector('.lds-dual-ring')).not.toBeNull();
		TestBed.inject(HttpTestingController).expectOne(request => request.url.endsWith('/search/Iron_Man'));
	});

	it('says so when the hero is not found', async () => {
		const fixture = TestBed.createComponent(HeroInfoPageComponent);
		fixture.detectChanges();
		TestBed.inject(HttpTestingController)
			.expectOne(request => request.url.endsWith('/search/Iron_Man'))
			.flush({ response: 'error', error: 'character with given name not found' });
		await fixture.whenStable();

		expect(fixture.nativeElement.querySelector('.hero')).toBeNull();
		expect(fixture.nativeElement.textContent).toContain('No hero with this name.');
	});

	it('a SuperHero API error other than "not found" is shown as a server failure', async () => {
		const fixture = TestBed.createComponent(HeroInfoPageComponent);
		fixture.detectChanges();
		TestBed.inject(HttpTestingController)
			.expectOne(request => request.url.endsWith('/search/Iron_Man'))
			.flush({ response: 'error', error: 'access denied' });
		await fixture.whenStable();

		expect(fixture.nativeElement.textContent).toContain('The server did not answer.');
	});

	it('says so when the server does not answer', async () => {
		const fixture = TestBed.createComponent(HeroInfoPageComponent);
		fixture.detectChanges();
		TestBed.inject(HttpTestingController)
			.expectOne(request => request.url.endsWith('/search/Iron_Man'))
			.flush('', { status: 503, statusText: 'Service Unavailable' });
		await fixture.whenStable();

		expect(fixture.nativeElement.querySelector('.lds-dual-ring')).toBeNull();
		expect(fixture.nativeElement.textContent).toContain('The server did not answer.');
	});

	it('"Back" opens the search when the page was opened by a direct link', async () => {
		const fixture = TestBed.createComponent(HeroInfoPageComponent);
		const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
		fixture.detectChanges();
		(fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.back')!.click();

		expect(navigate).toHaveBeenCalledWith(['/user', 'search']);
		TestBed.inject(HttpTestingController).expectOne(request => request.url.endsWith('/search/Iron_Man'));
	});
});
