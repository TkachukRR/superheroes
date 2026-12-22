import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, output, signal } from '@angular/core';

/** How long each number of the countdown stays. */
const TICK_MS = 800;

/** Counts 3, 2, 1 and tells when it is over. */
@Component({
	selector: 'app-timer',
	templateUrl: './timer.component.html',
	styleUrls: ['./timer.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class TimerComponent implements OnInit {
	public readonly count = signal(3);
	public readonly timerFinished = output<void>();

	private timer?: ReturnType<typeof setInterval>;

	constructor() {
		inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
	}

	public ngOnInit(): void {
		this.timer = setInterval(() => {
			if (this.count() > 1) {
				this.count.update(count => count - 1);

				return;
			}
			clearInterval(this.timer);
			this.timerFinished.emit();
		}, TICK_MS);
	}
}
