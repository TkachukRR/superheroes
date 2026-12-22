import { TestBed } from '@angular/core/testing';
import { TimerComponent } from './timer.component';

describe('TimerComponent', () => {
	afterEach(() => vi.useRealTimers());

	it('counts 3, 2, 1 and emits once', () => {
		vi.useFakeTimers();
		const fixture = TestBed.createComponent(TimerComponent);
		const finished = vi.fn();
		fixture.componentInstance.timerFinished.subscribe(finished);
		const shown = [];
		for (let i = 0; i < 3; i++) {
			fixture.detectChanges();
			shown.push(fixture.nativeElement.textContent.trim());
			expect(finished).not.toHaveBeenCalled();
			vi.advanceTimersByTime(800);
		}

		expect(shown).toEqual(['3', '2', '1']);
		vi.advanceTimersByTime(3000);
		expect(finished).toHaveBeenCalledTimes(1);
	});

	it('stops the interval when destroyed', () => {
		vi.useFakeTimers();
		const fixture = TestBed.createComponent(TimerComponent);
		fixture.detectChanges();
		const finished = vi.fn();
		fixture.componentInstance.timerFinished.subscribe(finished);
		fixture.destroy();

		vi.advanceTimersByTime(5000);
		expect(finished).not.toHaveBeenCalled();
		expect(fixture.componentInstance.count()).toBe(3);
	});
});
