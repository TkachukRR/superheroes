import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
	ApiStatusService,
	WAKING_HINT_DELAY_MS,
	WARM_UP_RETRIES,
	WARM_UP_RETRY_DELAY_MS,
	WARM_UP_TIMEOUT_MS
} from './api-status.service';
import { environment } from '../../../environments/environment';

const READY_URL = `${environment.apiBaseUrl}/health/ready`;

describe('ApiStatusService', () => {
	let service: ApiStatusService;
	let http: HttpTestingController;

	beforeEach(() => {
		vi.useFakeTimers();
		TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
		service = TestBed.inject(ApiStatusService);
		http = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		http.verify();
		vi.useRealTimers();
	});

	it('is ready without the waking-up line when a warm server answers quickly', () => {
		service.warmUp();
		expect(service.status()).toBe('checking');

		http.expectOne(READY_URL).flush({ status: 'ok' });
		expect(service.status()).toBe('ready');

		vi.advanceTimersByTime(WAKING_HINT_DELAY_MS);
		expect(service.status()).toBe('ready');
	});

	it('shows the waking-up line while a cold server starts, then becomes ready', () => {
		service.warmUp();
		vi.advanceTimersByTime(WAKING_HINT_DELAY_MS);
		expect(service.status()).toBe('waking');

		http.expectOne(READY_URL).flush({ status: 'ok' });
		expect(service.status()).toBe('ready');
	});

	it('retries a failed check and becomes ready when a retry succeeds', () => {
		service.warmUp();
		http.expectOne(READY_URL).flush(null, { status: 503, statusText: 'Service Unavailable' });
		expect(service.status()).not.toBe('unavailable');

		vi.advanceTimersByTime(WARM_UP_RETRY_DELAY_MS);
		http.expectOne(READY_URL).flush({ status: 'ok' });
		expect(service.status()).toBe('ready');
	});

	it('is unavailable after every retry fails, and a new warm-up starts over', () => {
		service.warmUp();
		for (let attempt = 0; attempt <= WARM_UP_RETRIES; attempt++) {
			http.expectOne(READY_URL).flush(null, { status: 503, statusText: 'Service Unavailable' });
			vi.advanceTimersByTime(WARM_UP_RETRY_DELAY_MS);
		}
		expect(service.status()).toBe('unavailable');

		service.warmUp();
		expect(service.status()).toBe('checking');
		http.expectOne(READY_URL).flush({ status: 'ok' });
		expect(service.status()).toBe('ready');
	});

	it('gives up on a request that hangs longer than the cold-start timeout', () => {
		service.warmUp();
		for (let attempt = 0; attempt <= WARM_UP_RETRIES; attempt++) {
			const request = http.expectOne(READY_URL);
			vi.advanceTimersByTime(WARM_UP_TIMEOUT_MS);
			expect(request.cancelled).toBe(true);
			vi.advanceTimersByTime(WARM_UP_RETRY_DELAY_MS);
		}
		expect(service.status()).toBe('unavailable');
	});
});
