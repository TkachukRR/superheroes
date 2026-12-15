import { TestBed } from '@angular/core/testing';
import { ApiStatusComponent } from './api-status.component';
import { ApiStatusService } from '../../services/api-status.service';

describe('ApiStatusComponent', () => {
	const setup = () => {
		const warmUp = vi.fn();
		TestBed.configureTestingModule({ providers: [{ provide: ApiStatusService, useValue: { status: () => status, warmUp } }] });
		const fixture = TestBed.createComponent(ApiStatusComponent);

		return { fixture, warmUp, element: fixture.nativeElement as HTMLElement };
	};
	let status = 'checking';

	it('shows nothing while checking or when ready', () => {
		for (const value of ['checking', 'ready']) {
			status = value;
			const { fixture, element } = setup();
			fixture.detectChanges();
			expect(element.textContent?.trim()).toBe('');
			TestBed.resetTestingModule();
		}
	});

	it('explains the wait while the free server wakes up', () => {
		status = 'waking';
		const { fixture, element } = setup();
		fixture.detectChanges();
		expect(element.querySelector('[role="status"]')?.textContent).toContain('Waking up the free server');
	});

	it('offers to try again when the server does not answer', () => {
		status = 'unavailable';
		const { fixture, element, warmUp } = setup();
		fixture.detectChanges();
		expect(element.querySelector('[role="alert"]')?.textContent).toContain('not responding');

		element.querySelector<HTMLButtonElement>('.api-status__retry')!.click();
		expect(warmUp).toHaveBeenCalledOnce();
	});
});
