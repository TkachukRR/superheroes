// Copy this file to environment.ts and paste your SuperHero API token.
// Get a free token at https://www.superheroapi.com (sign in with GitHub).
// environment.ts is git-ignored, so the token stays out of the repository.
// Note: in a browser-only app the token still ends up in the built bundle.
export const environment = {
	superHeroApiUrl: 'https://www.superheroapi.com',
	superHeroApiToken: 'YOUR_TOKEN_HERE',
	// The backend in api/ (`docker compose up`). The Pages deploy replaces it with the API_BASE_URL repository variable.
	apiBaseUrl: 'http://localhost:8080'
};
