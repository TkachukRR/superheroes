import { DOCUMENT, Location } from '@angular/common';
import { inject } from '@angular/core';
import { NavigationError } from '@angular/router';
import { MessageService } from './services/message.service';

/** sessionStorage key: when this tab was last reloaded for a missing page file. */
export const RELOADED_AT_KEY = 'reloadedAt';
/** A second failure this soon after a reload means that reloading does not help. */
export const RELOAD_PAUSE_MS = 30_000;

/** What Chrome, Firefox and Safari say when the file of a lazy page cannot be loaded. */
const LOAD_FAILED = /dynamically imported module|importing a module script failed/i;

/**
 * Each deploy deletes the page files of the previous one, so in a tab opened before it a menu click fails.
 * Opens the requested page with a full load, which brings the new version.
 */
export function reloadOnStaleChunk({ error, url }: NavigationError): void {
	if (!(error instanceof Error && LOAD_FAILED.test(error.message))) {
		return;
	}
	const window = inject(DOCUMENT).defaultView!;
	const reloadedAt = Number(window.sessionStorage.getItem(RELOADED_AT_KEY));
	if (!window.navigator.onLine || Date.now() - reloadedAt < RELOAD_PAUSE_MS) {
		inject(MessageService).warning('Could not open the page. Check the connection and reload the site.');

		return;
	}
	window.sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
	window.location.assign(inject(Location).prepareExternalUrl(url));
}
