import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { HeroCardComponent } from './hero-card.component';
import { UserSessionService } from '../../services/user-session.service';
import { LocalStorageService } from '../../services/localStorage.service';
import { Hero } from '../../interfaces';
import { makeHero, makeUser, signIn } from '../../../../testing/heroes';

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

	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		signIn(makeUser());
		TestBed.configureTestingModule({ providers: [provideRouter([])] });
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

		const saved = TestBed.inject(LocalStorageService).getFullUserInfoByEmail('demo@example.com');
		expect(saved.selectedHero).toBe('2');
		expect(saved.favourites.map(hero => hero.name)).toEqual(['Iron Man', 'Hulk']);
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
	});

	it('a click on the card opens the hero page', async () => {
		const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
		const fixture = TestBed.createComponent(HostComponent);
		await fixture.whenStable();

		fixture.nativeElement.querySelector('.card').click();
		expect(navigate).toHaveBeenCalledWith(['/hero-info', 'Iron_Man']);
	});
});
