# Angular Superheroes

![Preview](.github/preview.png)

A superhero battle game built with Angular 22 (standalone, zoneless, signals). Find heroes through the public [SuperHero API](https://www.superheroapi.com), pick a favourite, fight a random opponent and collect power-ups. Your battle history is saved.

**Live demo:** https://tkachukrr.github.io/superheroes/

## Features

- **Hero search by name** against the SuperHero API, called through the backend so the token never reaches the browser ([ADR 0009](docs/adr/0009-superhero-api-proxy.md)). Keeps your last 5 searches and has an on-screen letter keyboard.
- **Hero details page** (`/hero-info/:hero`, by id; a name works too) with each hero's power stats.
- **One menu on every page:** Find heroes, My profile (heroes, battle history, power-ups), Battle, Leaderboard, Log out. The open section is highlighted.
- **Favourite heroes.** Pick the hero you'll fight with. Favourites, the selected hero, power-ups and battle history are stored by the API in PostgreSQL, so they follow the account to another browser; nothing user-related is kept in `localStorage`.
- **Battles.** Your hero fights a random opponent. Their stats stand side by side before the fight, a 3-2-1 countdown runs over the fighters, and the result shows how much of each total was luck. The server picks the opponent (never a hero with unknown stats), reads both heroes' stats, adds a random 0–100 to each side and stores the result, so a win cannot be faked from the browser. The opponent stays the same after a reload until it is fought. A countdown runs before the result is shown.
- **XP, levels and a leaderboard.** A win gives 30 XP, a draw 15, a loss 10; the header shows the level. `/leaderboard` is public and shows the top 10 without emails.
- **Power-ups.** A win earns 0–3 power-ups such as Mjolnir, Flash boots or Captain America shield. Each one adds +10 to a power stat and is spent with the fight.
- **Battle history.** A table that you can sort by hero, date, opponent or result. A battle stays in the history after its hero is removed from the favourites.
- **Login and session.** Sign in, create an account or press **Try the demo** (a shared demo account, no password). The API checks the password and returns a JWT that lasts 1 hour; it is kept in `sessionStorage` and sent as `Authorization: Bearer` by an HTTP interceptor. **Log out** revokes the token on the server (except for the shared demo account, whose token is only dropped by the browser and expires within the hour) and opens the login page; a 401 from the API does the same.
- **Route guards.** `authGuard` protects every page except login and the leaderboard, including each child of `/user` (`canActivateChild`); after sign-in the page the visitor asked for opens. `guestGuard` keeps signed-in users off the login page. `checkFavouritesGuard` blocks the battle page until a hero is selected. Both wait until the user's data is loaded from the API. Every page is lazy-loaded.
- **Custom email validators** (`supportsDomains`, `maxLengthAfterAt`, `allowedDotsBeforeAt`) in `shared/custom.validators.ts`, from the 2023 version. The login form does not use them (`maxLengthAfterAt(5)` rejects `user@gmail.com`); it checks ordinary email syntax and the API's password length ([ADR 0007](docs/adr/0007-jwt-authentication.md)).
- **Message window** for success and warning notifications.
- **CSS animations** (pages, cards, stat bars, countdown, result, level) without a library; they are off when the system asks for reduced motion.

## Problems and solutions

The app was written in 2023 for Angular 15. In December 2026 it was updated to Angular 22 one major version at a time, and these problems came up on the way:

| Problem | Solution |
|---|---|
| Without zone.js the search page stayed on the spinner: HTTP callbacks, the toast timer and the battle countdown changed plain fields, and nothing re-rendered. | State that changes outside a template event lives in signals; all components are OnPush ([ADR 0001](docs/adr/0001-zoneless-with-signals.md)). |
| Removing a hero on the Favourites page did not remove its card (a bug since Angular 15: the page kept the old array). | The signed-in user is one signal, replaced immutably, so every view that reads it updates. |
| On Angular 22 the initial bundle grew from 360 kB to 428 kB; every page was in one `AppModule`. | Standalone components and lazy routes: 293 kB raw, 79 kB transferred ([ADR 0002](docs/adr/0002-lazy-standalone-routes.md)). |
| The build inlined the Google Fonts CSS with 120+ Japanese subsets of the header font: first a 102 kB component style over budget, then a 127 kB `index.html`. Lighthouse performance 73, LCP 5.2 s. | Self-hosted latin subsets (61 kB) with `preload`: performance 97–98, LCP 0.6 s ([ADR 0003](docs/adr/0003-self-hosted-latin-fonts.md)). |
| Lighthouse accessibility 82: the search button had no name, and on phones the User Info / Log out buttons covered the search input; the yellow title had 2:1 contrast on the orange header. | `aria-label`, buttons in the page flow below 768px, darker header (3.4:1). Accessibility 100, pa11y WCAG 2.2 AA passes. |
| The API token was hard-coded in the source, and later still visible in the public bundle ([ADR 0004](docs/adr/0004-api-token-at-deploy-time.md)). | The front end calls `/api/heroes/*` on the backend, which adds the token from a server environment variable and caches answers; the bundle has no token ([ADR 0009](docs/adr/0009-superhero-api-proxy.md)). The old token is in git history and stays treated as public. |
| "Auth" was a browser emulation: the login page registered `111/111` and signed in by itself, passwords were plain text in `localStorage`, **Log out** only reset an expiry date and stayed on the page, and the guard on `/user` did not re-run for its child pages. | Sign-in against the API (hashed passwords, JWT in `sessionStorage`, token revoked on logout), a real login/register form and a demo button, logout opens `/login`, and `authGuard` also runs as `canActivateChild` ([ADR 0007](docs/adr/0007-jwt-authentication.md)). |
| Only 3 spec files, Karma, coverage counted only the files the tests imported. | Vitest, 69 tests, coverage over every file in `src/app` (97.7% statements) with a 90% gate in CI. |

## Tech stack

| Library | Version |
|---|---|
| [Angular](https://angular.dev) (standalone components, signals, zoneless, Router, Reactive Forms, HttpClient with fetch) | 22.3 |
| [TypeScript](https://www.typescriptlang.org) | 6.0 |
| [RxJS](https://rxjs.dev) | 7.8 |
| [Vitest](https://vitest.dev) through `ng test` (jsdom) | 5.1 |
| ESLint 10 (`angular-eslint` 22, flat config) + Prettier 3 | |
| Lighthouse CI + pa11y-ci (WCAG 2.2 AA) | |

## Getting started

Node version: see `.nvmrc` (24).

```bash
npm ci
cp src/environments/environment.example.ts src/environments/environment.ts   # apiBaseUrl = http://localhost:8080
docker compose up --build        # the API (see "API" below; needs api/.env)
npm start                        # ng serve, then open http://localhost:4200/
npm run build                    # production build into dist/browser
npm test -- --watch=false        # unit tests (Vitest)
npm test -- --watch=false --coverage
npm run lint                     # ESLint
npm run format:check             # Prettier
npm run audit:lighthouse         # Lighthouse CI on the production build
```

## Quality checks in CI

- **API** (`ci.yml`, job `api`): .NET build with warnings as errors, integration tests against PostgreSQL, Docker image build.
- **Checks** (`ci.yml`): gitleaks, Conventional Commits, ESLint, Prettier, Vitest with the coverage gate (90% statements, functions and lines, 85% branches), production build.
- **Quality audits** (`quality.yml`): Lighthouse (3 runs; accessibility and best practices at least 0.9) and pa11y (WCAG 2.2 AA with axe and HTML_CodeSniffer) on the production build.
- Dependabot, monthly and grouped. Kilo and Copilot can audit a PR read-only: `scripts/agents/agent-audit.sh <kilo|copilot> <pr|master>` ([AGENTS.md](AGENTS.md)).

## API (work in progress)

A real backend is being added step by step ([roadmap](docs/roadmap.md)). Stage 1 is done: an ASP.NET Core API with PostgreSQL that runs locally in Docker. The front end signs in, stores the user's data and searches heroes through it. It also wakes the API when it opens: it calls `/health/ready` without waiting for it and, if the free server is asleep, shows "Waking up the free server, this can take up to a minute" at the bottom of the page ([ADR 0008](docs/adr/0008-cold-start-warm-up.md)). The API address is `apiBaseUrl` in `environment.ts` (`http://localhost:8080` for `docker compose up`); the Pages deploy takes it from the `API_BASE_URL` repository variable.

| | |
|---|---|
| Stack | .NET 10 Minimal API, EF Core 10 + Npgsql, PostgreSQL 17, JWT (HS256, 1 h), Docker |
| Tests | xUnit v3 integration tests against a real PostgreSQL started by Testcontainers (`dotnet test`) |
| Code | [`api/`](api) |

### Run it locally

You need Docker Desktop and, for the tests, the .NET 10 SDK.

```bash
cp api/.env.example api/.env     # then paste your SuperHero API token and a random JWT key
openssl rand -base64 48          # prints a random key for Jwt__SigningKey
docker compose up --build        # API on http://localhost:8080, PostgreSQL in a volume
curl http://localhost:8080/health/ready
cd api && dotnet test            # integration tests (needs Docker running)
```

The OpenAPI document is at `http://localhost:8080/openapi/v1.json` (Development only).

### Endpoints

| Method and path | Auth | What it does |
|---|---|---|
| `POST /api/auth/register` | – | `{ email, password, name? }` → `{ token, expiresAt }`. Email syntax is checked, password 8–128 characters, 409 if the email is taken |
| `POST /api/auth/login` | – | `{ email, password }` → `{ token, expiresAt }`, 401 on a wrong email or password |
| `POST /api/auth/demo` | – | Token for the shared demo account (no password; its data is reset when the API starts, visitors stay signed in) |
| `POST /api/auth/logout` | JWT | Revokes all of the user's current tokens |
| `GET /api/me` | JWT | Id, email, name, selected hero, XP, wins, level, XP of the next level |
| `GET / POST /api/me/favourites`, `DELETE /api/me/favourites/{heroId}` | JWT | Favourite heroes, stored with the hero data from the SuperHero API |
| `PUT /api/me/selected-hero` | JWT | `{ heroId }`, must be a favourite |
| `GET /api/me/powerups` | JWT | Power-ups won in battles |
| `GET /api/me/battles` | JWT | Battle history, newest first |
| `POST /api/battles` | JWT | `{ id, opponent }`: the waiting battle, or a new one with a random opponent the server picks |
| `POST /api/battles/{id}/fight` | JWT | `{ heroId, powerups?: { power: 2 } }` → the result, both totals, rewards, XP and level; 409 if the battle is already over |
| `GET /api/leaderboard` | – | Top 10 by XP: name, level, XP, wins |
| `GET /api/heroes/search/{name}`, `GET /api/heroes/{id}` | JWT | SuperHero API through the server, with the server's token; successful answers cached for 24 h (cache capped at about 32 MB) |
| `GET /health`, `GET /health/ready` | – | Process is up / database answers too |

- `/api/auth/register`, `/login` and `/demo` together allow 5 requests per minute per client IP; the next one gets 429 with a `Retry-After` header.
- Request bodies over 64 KB get 413. A user keeps at most 50 favourites (hero ids 1–1000, hero JSON ≤16 KB) and the newest 100 battles.
- `/api/heroes/*` allows 30 requests per minute per client IP, so one visitor cannot use up the server's SuperHero API quota; an upstream error or timeout (15 s) is a 502.
- Battles are resolved on the server: it reads both heroes' stats itself, rolls the bonuses and stores XP and rewards ([ADR 0010](docs/adr/0010-server-side-battles.md)). `/api/battles` and `/api/leaderboard` together allow 60 requests per minute per client IP.
- Passwords are hashed with ASP.NET Core Identity's `PasswordHasher` (PBKDF2). Every token carries the user's token version; logout increments it, so old tokens get 401.
- Secrets come only from environment variables (`api/.env` locally, git-ignored). The API refuses to start without `ConnectionStrings__Default` and a `Jwt__SigningKey` of at least 32 bytes.
- Deploy: [`render.yaml`](render.yaml) is a Render Blueprint for a free Docker web service in Frankfurt; the database is Neon Free. The free service sleeps after 15 min without requests; the first request after that took 24–29 s in four measurements, later ones 0.2–1 s ([ADR 0006](docs/adr/0006-free-hosting-render-neon.md#what-cold-start-means-here)). Render asks for `ConnectionStrings__Default` and `SuperHero__Token` when the Blueprint is created and generates `Jwt__SigningKey` itself. Behind Render the client IP for rate limits comes from the `True-Client-IP` header (`Proxy__ClientIpHeader`).

## Routes

| Path | Page |
|---|---|
| `/login` | Sign in |
| `/user/search` | Hero search |
| `/user/info/heroes` | Favourite heroes |
| `/user/info/battles` | Battle history |
| `/user/info/powerups` | Power-ups |
| `/hero-info/:hero` | Hero details (id or name) |
| `/battle` | Battle |
| `/leaderboard` | Top 10 players (public) |

## Architecture decisions

- [0001 Zoneless change detection with signals](docs/adr/0001-zoneless-with-signals.md)
- [0002 Standalone components and lazy-loaded routes](docs/adr/0002-lazy-standalone-routes.md)
- [0003 Self-host the latin font subsets](docs/adr/0003-self-hosted-latin-fonts.md)
- [0004 SuperHero API token injected at deploy time](docs/adr/0004-api-token-at-deploy-time.md) (superseded by 0009)
- [0005 A real backend: ASP.NET Core API, PostgreSQL, Docker](docs/adr/0005-dotnet-api-backend.md)
- [0006 Free hosting: Render, Neon, GitHub Pages](docs/adr/0006-free-hosting-render-neon.md)
- [0007 Authentication with short-lived JWT access tokens](docs/adr/0007-jwt-authentication.md)
- [0008 Cold start: warm-up call and an honest message](docs/adr/0008-cold-start-warm-up.md)
- [0009 Call the SuperHero API through the backend](docs/adr/0009-superhero-api-proxy.md)
- [0010 Battles, XP and the leaderboard on the server](docs/adr/0010-server-side-battles.md)

## License

[MIT](LICENSE)
