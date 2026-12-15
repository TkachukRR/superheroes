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
	const buttons = (fixture: { nativeElement: HTMLElement }) =>
		[...fixture.nativeElement.querySelectorAll<HTMLButtonElement>('button')].map(button => button.textContent?.trim());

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
		expect(buttons(fixture)).toEqual(['Select', 'Add', 'Select', 'Add']);

		fixture.nativeElement.querySelectorAll('.hero__buttons-select')[0].click();
		await fixture.whenStable();
		expect(buttons(fixture)).toEqual(['Selected', 'Remove', 'Select', 'Add']);

		fixture.nativeElement.querySelectorAll('.hero__buttons-select')[1].click();
		await fixture.whenStable();
		expect(buttons(fixture)).toEqual(['Select', 'Remove', 'Selected', 'Remove']);

		expect(api.state.selectedHeroId).toBe('2');
		expect(api.state.favourites.map(hero => hero.name)).toEqual(['Iron Man', 'Hulk']);
	});

	it('the hero name is a link and the buttons name the hero for screen readers', async () => {
		const fixture = TestBed.createComponent(HostComponent);
		await fixture.whenStable();
		const card = (fixture.nativeElement as HTMLElement).querySelector('app-hero-card')!;

		expect(card.querySelector('.card__link')?.getAttribute('href')).toBe('/hero-info/Iron_Man');
		expect(card.querySelector('.hero__buttons-select')?.getAttribute('aria-label')).toBe('Select for battle: Iron Man');
		expect(card.querySelector('.hero__buttons-favourites')?.getAttribute('aria-label')).toBe('Add to favourites: Iron Man');
	});

	it('adds and removes a favourite', async () => {
		const fixture = TestBed.createComponent(HostComponent);
		await fixture.whenStable();
		const favouriteButton = () =>
			(fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.hero__buttons-favourites')!;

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
		expect(buttons(fixture)).toEqual(['Select', 'Add', 'Select', 'Add']);
	});

	it('a click on the card opens the hero page', async () => {
		const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
		const fixture = TestBed.createComponent(HostComponent);
		await fixture.whenStable();

		fixture.nativeElement.querySelector('.card').click();
		expect(navigate).toHaveBeenCalledWith(['/hero-info', 'Iron_Man']);
	});
});
