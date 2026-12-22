import {
	ApplicationConfig,
	inject,
	provideAppInitializer,
	provideBrowserGlobalErrorListeners,
	provideZonelessChangeDetection
} from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideRouter, withNavigationErrorHandler, withViewTransitions } from '@angular/router';
import { routes } from './app.routes';
import { authInterceptor } from './shared/services/auth.interceptor';
import { ApiStatusService } from './shared/services/api-status.service';
import { reloadOnStaleChunk } from './shared/stale-chunk';
import { forgetLegacyUserStore } from './shared/services/user-session.service';

export const appConfig: ApplicationConfig = {
	providers: [
		provideBrowserGlobalErrorListeners(),
		provideZonelessChangeDetection(),
		provideRouter(routes, withViewTransitions({ skipInitialTransition: true }), withNavigationErrorHandler(reloadOnStaleChunk)),
		provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
		// Wake the free API server while the visitor reads the first page (ADR 0008). Not awaited.
		provideAppInitializer(() => inject(ApiStatusService).warmUp()),
		provideAppInitializer(forgetLegacyUserStore)
	]
};
