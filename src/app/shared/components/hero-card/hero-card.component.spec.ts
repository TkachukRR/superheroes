import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { HeroCardComponent } from './hero-card.component';
import { UserSessionService } from '../../services/user-session.service';
import { Hero } from '../../interfaces';
import { MessageService } from '../../services/message.service';
import { makeHero } from '../../../../testing/heroes';
import { fakeApi, signIn } from '../../../../testing/fake-api';

@Component({
	imports: [HeroCardComponent],
	template: `@for (hero of heroes(); track hero.id) {
		<app-hero-card [hero]="hero" />
	}`
})
class HostComponent {
	public readonly heroes = signal<Hero[]>([makeHero(1, 'Iron Man'), makeHero(2, 'Hulk')]);
}

describe('HeroCardComponent', () => {
	/** What each button does, without the hero's name. */
	const buttons = (fixture: { nativeElement: HTMLElement }) =>
		[...fixture.nativeElement.querySelectorAll<HTMLButtonElement>('button')].map(
			button => button.getAttribute('aria-label')?.split(':')[0]
		);
	const badges = (fixture: { nativeElement: HTMLElement }) =>
		[...fixture.nativeElement.querySelectorAll('app-hero-card')].map(card => card.querySelector('.card__badge') !== null);

	let api: ReturnType<typeof fakeApi>;

	beforeEach(async () => {
		sessionStorage.clear();
		api = fakeApi();
		TestBed.configureTestingModule({ providers: [provideRouter([]), ...api.providers] });
		await signIn();
	});

	it('selecting a hero adds it to favourites and switching updates the other card', async () => {
		const fixture = TestBed.createComponent(HostComponent);
		await fixture.whenStable();
		expect(buttons(fixture)).toEqual(['Add to favourites', 'Select for battle', 'Add to favourites', 'Select for battle']);

		fixture.nativeElement.querySelectorAll('.card__select')[0].click();
		await fixture.whenStable();
		expect(buttons(fixture)).toEqual(['Remove from favourites', 'Selected for battle', 'Add to favourites', 'Select for battle']);
		expect(badges(fixture)).toEqual([true, false]);

		fixture.nativeElement.querySelectorAll('.card__select')[1].click();
		await fixture.whenStable();
		expect(buttons(fixture)).toEqual([
			'Remove from favourites',
			'Select for battle',
			'Remove from favourites',
			'Selected for battle'
		]);
		expect(badges(fixture)).toEqual([false, true]);

		expect(api.state.selectedHeroId).toBe('2');
		expect(api.state.favourites.map(hero => hero.name)).toEqual(['Iron Man', 'Hulk']);
	});

	it('the hero name is a link and the buttons name the hero for screen readers', async () => {
		const fixture = TestBed.createComponent(HostComponent);
		await fixture.whenStable();
		const card = (fixture.nativeElement as HTMLElement).querySelector('app-hero-card')!;

		expect(card.querySelector('.card__link')?.getAttribute('href')).toBe('/hero-info/1');
		expect(card.querySelector('.card__select')?.getAttribute('aria-label')).toBe('Select for battle: Iron Man');
		expect(card.querySelector('.card__favourite')?.getAttribute('aria-label')).toBe('Add to favourites: Iron Man');
	});

	it('adds and removes a favourite', async () => {
		const fixture = TestBed.createComponent(HostComponent);
		await fixture.whenStable();
		const favouriteButton = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.card__favourite')!;

		favouriteButton().click();
		await fixture.whenStable();
		expect(
			TestBed.inject(UserSessionService)
				.getFavourites()
				.map(hero => hero.id)
		).toEqual(['1']);

		favouriteButton().click();
		await fixture.whenStable();
		expect(TestBed.inject(UserSessionService).getFavourites()).toEqual([]);
		expect(api.state.favourites).toEqual([]);
	});

	it('reloads the stored state and warns when the API refuses a change', async () => {
		const fixture = TestBed.createComponent(HostComponent);
		await fixture.whenStable();
		const warning = vi.spyOn(TestBed.inject(MessageService), 'warning');
		api.failNext = true;

		await TestBed.inject(UserSessionService).addToFavourites(makeHero(1, 'Iron Man'));
		await fixture.whenStable();

		expect(warning).toHaveBeenCalledWith('Could not save the change. Reloaded your data.');
		expect(TestBed.inject(UserSessionService).getFavourites()).toEqual([]);
		expect(buttons(fixture)).toEqual(['Add to favourites', 'Select for battle', 'Add to favourites', 'Select for battle']);
	});

	it('a click on the card opens the hero page', async () => {
		const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
		const fixture = TestBed.createComponent(HostComponent);
		await fixture.whenStable();

		fixture.nativeElement.querySelector('.card').click();
		expect(navigate).toHaveBeenCalledWith(['/hero-info', '1']);
	});
});
