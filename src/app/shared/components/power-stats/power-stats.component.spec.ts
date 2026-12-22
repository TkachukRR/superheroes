import { TestBed } from '@angular/core/testing';
import { PowerStatsComponent } from './power-stats.component';
import { makeHero } from '../../../../testing/heroes';

describe('PowerStatsComponent', () => {
	it('shows each stat with a bar; an unknown one counts as 0', async () => {
		const fixture = TestBed.createComponent(PowerStatsComponent);
		fixture.componentRef.setInput('powerstats', { ...makeHero(1, 'Batman', 60).powerstats, combat: 'null' });
		await fixture.whenStable();
		const items = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.stats__item')];

		expect(items.map(item => item.querySelector('.stats__name')?.textContent)).toEqual([
			'combat',
			'durability',
			'intelligence',
			'power',
			'speed',
			'strength'
		]);
		expect(items.map(item => item.querySelector('.stats__value')?.textContent)).toEqual(['0', '60', '60', '60', '60', '60']);
		expect(items.map(item => item.querySelector<HTMLElement>('.stats__fill')?.style.width)).toEqual([
			'0%',
			'60%',
			'60%',
			'60%',
			'60%',
			'60%'
		]);
	});
});
