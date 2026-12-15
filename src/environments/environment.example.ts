// Copy this file to environment.ts. It holds no secret: the SuperHero API token lives only on the
// server (api/.env locally, a Render environment variable in production), see ADR 0009.
export const environment = {
	// The backend in api/ (`docker compose up`). The Pages deploy replaces it with the API_BASE_URL repository variable.
	apiBaseUrl: 'http://localhost:8080'
};
