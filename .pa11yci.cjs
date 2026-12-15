// pa11y-ci configuration: WCAG 2.2 AA with axe-core and HTML_CodeSniffer,
// against the locally served production build. CHROME_PATH lets CI reuse the
// browser preinstalled on the runner.
const base = process.env.PA11Y_BASE_URL ?? 'http://localhost:8080';

module.exports = {
	defaults: {
		standard: 'WCAG2AA',
		runners: ['axe', 'htmlcs'],
		timeout: 30000,
		// '/' opens the login page for a guest; wait for the lazy route to render.
		wait: 3000,
		// axe "incomplete" results (it could not compute the colors, e.g. text over
		// map tiles) are reported as warnings; confirmed violations stay errors.
		levelCapWhenNeedsReview: 'warning',
		chromeLaunchConfig: {
			...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
			args: ['--no-sandbox']
		}
	},
	urls: [`${base}/`]
};
