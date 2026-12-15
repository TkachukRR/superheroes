# ADR 0004: SuperHero API token injected at deploy time

- Status: superseded by [ADR 0009](0009-superhero-api-proxy.md) (stage 3, 2026-12-15)
- Date: 2026-12-10

## Context

The SuperHero API needs a personal token in the URL. The first version had the token hard-coded in `heroes.service.ts`, so it was in the repository and its history. The app is browser-only and is hosted on GitHub Pages, so there is no server that could hide the token.

## Decision

- The token lives in the git-ignored `src/environments/environment.ts`; the repository has only `environment.example.ts`.
- The Pages deploy workflow writes `environment.ts` from the `SUPERHERO_API_TOKEN` repository secret before the build.
- CI builds and tests with the example file and needs no token; the quality audits use the secret when it is available.
- gitleaks runs on every push and pull request.

## Consequences

- The token is no longer in the source code, and a new one never will be.
- The token is still in the built JavaScript of the public demo: anyone can read it in the browser. This is acceptable for a free, read-only demo token. A real product would call the API through a small server-side proxy.
- The old token is still in the git history; it should be treated as public.
