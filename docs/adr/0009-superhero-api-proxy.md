# ADR 0009: Call the SuperHero API through the backend

- Status: accepted; supersedes [ADR 0004](0004-api-token-at-deploy-time.md) (front end switched in stage 3)
- Date: 2026-12-14

## Context

The SuperHero API token is written into the build at deploy time, so it is readable in the public bundle ([ADR 0004](0004-api-token-at-deploy-time.md)). With a backend there is a place to hide it.

## Decision

- The API exposes `GET /api/heroes/search/{name}` and `GET /api/heroes/{id}` and forwards them to `superheroapi.com` with the token from `SuperHero__Token` (a Render environment variable).
- Responses are cached in memory (`IMemoryCache`, 24 h; hero data rarely changes), so repeated searches do not hit the upstream API.
- The proxy endpoints need a valid JWT, so the token cannot be used by anyone through our API.
- The front end drops `superHeroApiToken` from `environment*.ts`; `deploy.yml` no longer needs the `SUPERHERO_API_TOKEN` secret and instead gets `API_BASE_URL` (a repository variable, not a secret).

## Consequences

- The token is no longer in the bundle. The old token is in git history and in old bundles, so the owner gets a new token before stage 3 is deployed, if superheroapi.com allows it; otherwise the old token stays treated as public and only the new path hides it from now on.
- A cold API also delays hero search; the warm-up in [ADR 0008](0008-cold-start-warm-up.md) covers it.
