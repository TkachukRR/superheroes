import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { UserPowersupsComponent } from './user-powersups.component';
import { PowerupsNames, PowerupsTitles } from '../../shared/powersups.enums';
import { AvailablePowerup } from '../../shared/interfaces';
import { fakeApi, signIn } from '../../../testing/fake-api';

describe('UserPowersupsComponent', () => {
	const open = async (powerups: AvailablePowerup[]) => {
		sessionStorage.clear();
		TestBed.configureTestingModule({ providers: [provideRouter([]), ...fakeApi({ powerups }).providers] });
		await signIn();
	};

	it('says when there are no power-ups', async () => {
		await open([]);
		const fixture = TestBed.createComponent(UserPowersupsComponent);
		await fixture.whenStable();
		expect(fixture.nativeElement.textContent).toContain('No power-ups yet. Win a battle to get some.');
		expect((fixture.nativeElement as HTMLElement).querySelector('.empty a')?.getAttribute('href')).toBe('/battle');
	});

	it('lists the power-ups with uses left', async () => {
		await open([{ title: PowerupsTitles.Power, powerName: PowerupsNames.Power, addPowerfull: 10, quantity: 2 }]);
		const fixture = TestBed.createComponent(UserPowersupsComponent);
		await fixture.whenStable();
		const text = (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ');

		expect(text).toContain('Title: Mjolnir');
		expect(text).toContain('Add to power +10');
		expect(text).toContain('Uses left: 2');
	});
});
