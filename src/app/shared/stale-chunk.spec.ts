import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withNavigationErrorHandler } from '@angular/router';
import { MessageService } from './services/message.service';
import { RELOADED_AT_KEY, reloadOnStaleChunk } from './stale-chunk';

describe('reloadOnStaleChunk', () => {
	const assign = vi.fn();
	const stored = new Map<string, string>();
	let onLine: boolean;
	const warning = vi.fn();

	/** Opens a lazy page whose file fails to load with this message. */
	async function open(message: string) {
		const routes = [{ path: 'battle', loadComponent: () => Promise.reject(new TypeError(message)) }];
		const defaultView = {
			location: { assign },
			navigator: { onLine },
			sessionStorage: {
				getItem: (key: string) => stored.get(key) ?? null,
				setItem: (key: string, value: string) => stored.set(key, value)
			}
		};
		TestBed.configureTestingModule({ providers: [provideRouter(routes, withNavigationErrorHandler(reloadOnStaleChunk))] });
		const router = TestBed.inject(Router);
		vi.spyOn(TestBed.inject(MessageService), 'warning').mockImplementation(warning);
		vi.spyOn(TestBed.inject(DOCUMENT), 'defaultView', 'get').mockReturnValue(defaultView as never);
		await router.navigateByUrl('/battle?from=menu').catch(() => undefined);
		vi.restoreAllMocks();
	}

	beforeEach(() => {
		assign.mockClear();
		warning.mockClear();
		stored.clear();
		onLine = true;
	});

	it.each([
		'Failed to fetch dynamically imported module: https://example.org/chunk-1.js',
		'error loading dynamically imported module: https://example.org/chunk-1.js',
		'Importing a module script failed.'
	])('opens the requested page with a full load: %s', async message => {
		await open(message);
		expect(assign).toHaveBeenCalledExactlyOnceWith('/battle?from=menu');
	});

	it('does not reload again and again', async () => {
		stored.set(RELOADED_AT_KEY, String(Date.now() - 1000));
		await open('Failed to fetch dynamically imported module');
		expect(assign).not.toHaveBeenCalled();
		expect(warning).toHaveBeenCalledOnce();
	});

	it('does not reload without a connection', async () => {
		onLine = false;
		await open('Failed to fetch dynamically imported module');
		expect(assign).not.toHaveBeenCalled();
		expect(warning).toHaveBeenCalledOnce();
	});

	it('leaves other navigation errors alone', async () => {
		await open('Something else');
		expect(assign).not.toHaveBeenCalled();
		expect(stored.size).toBe(0);
	});
});
