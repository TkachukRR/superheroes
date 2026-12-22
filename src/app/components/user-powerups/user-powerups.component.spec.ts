import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { UserPowerupsComponent } from './user-powerups.component';
import { PowerStat, PowerupTitle } from '../../shared/powerups.enums';
import { AvailablePowerup } from '../../shared/interfaces';
import { fakeApi, signIn } from '../../../testing/fake-api';

describe('UserPowerupsComponent', () => {
	const open = async (powerups: AvailablePowerup[]) => {
		sessionStorage.clear();
		TestBed.configureTestingModule({ providers: [provideRouter([]), ...fakeApi({ powerups }).providers] });
		await signIn();
	};

	it('says when there are no power-ups', async () => {
		await open([]);
		const fixture = TestBed.createComponent(UserPowerupsComponent);
		await fixture.whenStable();
		expect(fixture.nativeElement.textContent).toContain('No power-ups yet. Win a battle to get some.');
		expect((fixture.nativeElement as HTMLElement).querySelector('.empty a')?.getAttribute('href')).toBe('/battle');
	});

	it('lists the power-ups with uses left', async () => {
		await open([{ title: PowerupTitle.Power, powerName: PowerStat.Power, addPowerfull: 10, quantity: 2 }]);
		const fixture = TestBed.createComponent(UserPowerupsComponent);
		await fixture.whenStable();
		const text = (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ');

		expect(text).toContain('Mjolnir');
		expect(text).toContain('+10 power');
		expect(text).toContain('Uses left: 2');
	});
});
