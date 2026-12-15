# AGENTS.md: rules for coding agents

Rules for every coding agent (Claude Code, Kilo Code, GitHub Copilot) in this repository. Adapted from `TkachukRR/project-template`.

## 1. Project

A superhero battle game, a portfolio demo. Heroes come from the public [SuperHero API](https://www.superheroapi.com) through the backend's proxy; accounts, favourites, power-ups and battle history are stored by the backend in `api/` (ASP.NET Core, PostgreSQL, Docker), added by the stages in [docs/roadmap.md](docs/roadmap.md). The front end signs in with a JWT kept in `sessionStorage`. Live demo: https://tkachukrr.github.io/superheroes/ (GitHub Pages, deployed from `master`).

- Angular 22, TypeScript strict, standalone components, zoneless change detection, OnPush, `inject()`, signals, lazy routes (`src/app/app.routes.ts`).
- Unit tests: Vitest through `ng test` (`@angular/build:unit-test`, jsdom).
- Node version: `.nvmrc`. Install with `npm ci`.
- `src/environments/environment.ts` is git-ignored (copy `environment.example.ts`); it holds only `apiBaseUrl`. The Pages deploy fills it from the `API_BASE_URL` repository variable. The SuperHero API token lives only on the server (`SuperHero__Token`).

## 2. Scope

Keep it a small demo. No SSR, i18n or new runtime dependencies unless the owner asks. The owner asked for the backend in `api/`; follow [docs/roadmap.md](docs/roadmap.md) and the ADRs 0005–0009 for its scope.

## 3. Workflow

1. Work on your own branch (`claude/<topic>`, `kilo/<topic>`, `copilot/<topic>`) and open a PR to `master`. The owner reviews and merges.
2. Commits and PR text are in English and follow Conventional Commits (`feat:`, `fix:`, `docs:`, `build:`, `ci:`, `test:`, `refactor:`, `style:`, `chore:`); commitlint checks them in CI and in the `commit-msg` hook.
3. Do not add, remove or update a dependency without the owner's approval.
4. Never invent facts in the README; describe only what the code does.

## 4. Coding principles

- Standalone components, `inject()`, no `NgModule`, no zone.js.
- State that changes outside a template event (HTTP responses, timers) lives in signals; replace objects and arrays instead of mutating them, so OnPush views update.
- Templates in `.html`, styles in `.scss` (ESLint enforces it).
- Prefer the simplest solution; no abstractions "for the future".

## 5. Checks (run for every code change)

`npm run lint` · `npm run format:check` · `npm test -- --watch=false` · `npm run build`

For changes in `api/`: `cd api && dotnet build && dotnet test` (Docker must be running for the tests).

- Add or update tests for changed behavior.
- Never skip or weaken a test or a CI check to make it pass.
- Update the README when features, routes, versions or commands change.

## 6. Security

Never commit secrets, tokens or `.env` files; never put the API token into `environment.example.ts` or `api/.env.example`. CI runs gitleaks on every push and PR.

## 7. Agent roles and independent review

- **Claude Code** is the primary agent: plans, implements and opens PRs.
- **Kilo Code and GitHub Copilot** (free plans) are read-only reviewers by default. Run them with `scripts/agents/agent-audit.sh <kilo|copilot> <pr-number|master>` on the owner's machine; see [scripts/agents/README.md](scripts/agents/README.md). Reports stay in `.local/reports/`.
- The author of a change does not review it. Reviewers report findings; they do not implement them unless asked.
- Free models report false positives: every finding is checked before it is acted on.
