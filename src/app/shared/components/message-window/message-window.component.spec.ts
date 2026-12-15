import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageWindowComponent } from './message-window.component';
import { MessageService } from '../../services/message.service';

describe('MessageWindowComponent', () => {
	let fixture: ComponentFixture<MessageWindowComponent>;
	let messages: MessageService;
	const toast = () => (fixture.nativeElement as HTMLElement).querySelector('.message');

	beforeEach(() => {
		vi.useFakeTimers();
		fixture = TestBed.createComponent(MessageWindowComponent);
		messages = TestBed.inject(MessageService);
		fixture.detectChanges();
	});

	afterEach(() => vi.useRealTimers());

	it('shows a success toast and hides it after 2 s', () => {
		messages.success('Saved');
		fixture.detectChanges();
		expect(toast()?.textContent?.trim()).toBe('Saved');
		expect(toast()?.classList).toContain('message-success');

		vi.advanceTimersByTime(2000);
		fixture.detectChanges();
		expect(toast()).toBeNull();
	});

	it('a new toast restarts the timer', () => {
		messages.warning('First');
		vi.advanceTimersByTime(1500);
		messages.warning('Second');
		vi.advanceTimersByTime(1000);
		fixture.detectChanges();

		expect(toast()?.textContent?.trim()).toBe('Second');
		expect(toast()?.classList).toContain('message-warning');

		vi.advanceTimersByTime(1000);
		fixture.detectChanges();
		expect(toast()).toBeNull();
	});

	it('does not cover the page and is announced to screen readers', () => {
		messages.warning('Oops');
		fixture.detectChanges();
		const element = fixture.nativeElement as HTMLElement;

		expect(element.querySelector('.backdrop')).toBeNull();
		expect(element.querySelector('[role="status"]')?.contains(toast())).toBe(true);
	});
});
