import { TestBed } from '@angular/core/testing';
import { UserPowersupsComponent } from './user-powersups.component';
import { PowerupsNames, PowerupsTitles } from '../../shared/powersups.enums';
import { AvailablePowerup } from '../../shared/interfaces';
import { fakeApi, signIn } from '../../../testing/fake-api';

describe('UserPowersupsComponent', () => {
	const open = async (powerups: AvailablePowerup[]) => {
		sessionStorage.clear();
		TestBed.configureTestingModule({ providers: fakeApi({ powerups }).providers });
		await signIn();
	};

	it('says when there are no power-ups', async () => {
		await open([]);
		const fixture = TestBed.createComponent(UserPowersupsComponent);
		await fixture.whenStable();
		expect(fixture.nativeElement.textContent).toContain("You don't have available power ups.");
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
