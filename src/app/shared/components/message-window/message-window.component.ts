import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MessageService } from '../../services/message.service';

@Component({
	selector: 'app-message-window',
	templateUrl: './message-window.component.html',
	styleUrls: ['./message-window.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class MessageWindowComponent {
	public readonly showTimeMs = input(2000);

	public readonly messageText = signal('');
	public readonly type = signal<'success' | 'warning'>('warning');

	private hideTimeout?: ReturnType<typeof setTimeout>;

	constructor() {
		inject(DestroyRef).onDestroy(() => clearTimeout(this.hideTimeout));
		inject(MessageService)
			.messageWindow$.pipe(takeUntilDestroyed())
			.subscribe(messageWindow => {
				this.messageText.set(messageWindow.messageText);
				this.type.set(messageWindow.type);

				// A new message restarts the timer, so it is not hidden early by the previous one.
				clearTimeout(this.hideTimeout);
				this.hideTimeout = setTimeout(() => this.messageText.set(''), this.showTimeMs());
			});
	}
}
