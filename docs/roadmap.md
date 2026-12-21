# Roadmap: real backend for Superheroes

Goal: replace the `localStorage` emulation with a real ASP.NET Core API, PostgreSQL and JWT auth, hosted for free with no payment card. Decisions: [ADR 0005](adr/0005-dotnet-api-backend.md) (stack), [0006](adr/0006-free-hosting-render-neon.md) (hosting and database), [0007](adr/0007-jwt-authentication.md) (auth), [0008](adr/0008-cold-start-warm-up.md) (cold start), [0009](adr/0009-superhero-api-proxy.md) (SuperHero API proxy).

Rules for every stage:

- One stage = one PR to `master` (a large stage may be split). Claude opens it; **Roman reviews and merges**.
- No secret is ever committed: real values live only in local `.env` (git-ignored), Render environment variables and GitHub Secrets. The repo has `.env.example` files with placeholders. gitleaks must stay green.
- Every PR passes the existing checks (lint, format, Angular tests with the 90% coverage gate, build) plus the new .NET job.
- The live demo keeps working after every merge: the API is deployed (stage 2) before the front end switches to it (stage 3).

---

## Stage 1. API: login + hero collection, Docker, docker compose (local only)

**Claude does**

- `api/` with an ASP.NET Core (.NET 10) Minimal API, EF Core + Npgsql, first migration (`users`, `favourite_heroes`, `powerups`, `battles`).
- Endpoints: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/me`; `GET/POST/DELETE /api/me/favourites`, `PUT /api/me/selected-hero`, `GET /api/me/powerups`, `GET/POST /api/me/battles`; `GET /api/heroes/search/{name}`, `GET /api/heroes/{id}` (proxy with cache); `GET /health`, `GET /health/ready`.
- Password hashing, JWT with `token_version`, rate limit on `/api/auth/*`, CORS from config, OpenAPI document in Development.
- `POST /api/auth/demo` for the shared demo account; `POST /api/me/powerups` and `POST /api/me/powerups/use` so the front end can keep its current power-up rules until stage 4.
- Multi-stage `api/Dockerfile` (non-root), `docker-compose.yml` (api + postgres with a named volume), `api/.env.example`.
- xUnit integration tests (WebApplicationFactory + Testcontainers Postgres); an `api` job in `ci.yml`.
- README "Run the API locally" section; `AGENTS.md` scope updated (backend now allowed).

**Roman does**

- Installs Docker Desktop and the .NET 10 SDK on the Mac (if not yet).
- Copies `api/.env.example` to `api/.env`, puts in his SuperHero API token and any random JWT key (the README gives a one-line command to generate it).
- Approves the new NuGet dependencies in the PR (AGENTS.md rule 3).

**Acceptance criteria**

- `docker compose up --build` starts both containers from a clean checkout; `GET http://localhost:8080/health/ready` returns 200.
- Register → login returns a JWT; `GET /api/me` with it returns 200, without it 401.
- After `POST /api/auth/logout` the old token gets 401.
- The same email cannot register twice (409); a bad email or short password gets 400 with a reason.
- The 6th request to `/api/auth/*` (register, login, demo together) within a minute from one IP gets 429.
- Passwords in the `users` table are hashes, not plain text (checked with `psql`).
- `docker compose down && docker compose up` keeps the data (volume).
- Hero search through `/api/heroes/search/batman` works and the second call is served from cache (no upstream request in the log).
- `dotnet test` green locally and in CI; no secrets in the diff (gitleaks green).

**How Roman checks it**: run the commands from the README section "API" with `curl`; the OpenAPI document is at `/openapi/v1.json`.

---

## Stage 2. Deploy the API: Render + Neon

**Claude does**

- `render.yaml` (Blueprint: Docker web service, root `api/`, Frankfurt, free plan, health check `/health`), or step-by-step settings if Roman prefers the dashboard.
- EF Core migrations applied on API start (safe for a single instance).
- Forwarded headers so the rate limiter sees the visitor's IP, not the proxy's. On Render this is `True-Client-IP`, not the last `X-Forwarded-For` hop (see ADR 0007).
- The front end is not changed in this stage, so the live demo keeps working as it is.
- Measures cold and warm start (5 + 5 calls to `/health/ready` after ≥15 min idle) and writes the numbers into ADR 0006 and the README.

**Roman does** (only he can create accounts; none needs a card)

1. Neon: sign up with GitHub, create project `superheroes` in AWS Frankfurt, copy the connection string.
2. Render: sign up with GitHub, connect the `superheroes` repo, create the service from the Blueprint (or by the steps Claude gives).
3. In Render → Environment, set `ConnectionStrings__Default` (Neon), `Jwt__SigningKey` (new random key, not the local one), `SuperHero__Token` (new token if possible, ADR 0009), `Cors__AllowedOrigins=https://tkachukrr.github.io`.
4. Merges the PR and opens `/health/ready` on the Render URL.

**Acceptance criteria**

- `https://<service>.onrender.com/health/ready` returns 200.
- Register, login, favourites and logout work against the Render URL (curl or the OpenAPI page); data persists in Neon after a redeploy.
- Logins from two different IPs have separate rate-limit budgets (the 429 for one does not block the other).
- The live demo on GitHub Pages is unchanged and still works.
- A request from another origin is refused by CORS.
- Measured cold/warm times are in ADR 0006 and the README.
- No secret value appears in the repo, the Actions logs or the bundle.
- Render and Neon dashboards show the free plan and no payment method.

---

## Stage 3. Front end on the deployed API: real login, real logout, guards

**Claude does**

- `environment.apiBaseUrl` (`http://localhost:8080` in development); `superHeroApiToken` removed from `environment*.ts`.
- `deploy.yml` writes the `API_BASE_URL` repository variable (the Render URL from stage 2) into `environment.ts`, so the live demo talks to the deployed API as soon as this PR merges.
- `AuthService` on the API; JWT in `sessionStorage`; `HttpInterceptor` adds the header and sends 401 to `/login`.
- Login page: real form with ordinary email syntax and password-length checks (the old `maxLengthAfterAt(5)` demo validator is not reused: it rejects `user@gmail.com`), register mode, "Try the demo" button; the auto-registration of `111/111` is removed.
- Log out: calls the API, clears the token, navigates to `/login`.
- `authGuard` on every protected route, including `/user/search`, `/user/info/*`, `/hero-info/:heroName`, `/battle`.
- Favourites, selected hero, power-ups and battle history read and write through the API; `LocalStorageService` user store removed.
- Warm-up call to `/health/ready` on app start and the "waking up the server" status line (ADR 0008).
- Unit tests updated (coverage gate stays at 90%); README Features and the Problems & solutions table updated; ADR 0004 marked superseded.

**Roman does**

- Runs the API with `docker compose up` and the front end with `npm start`, clicks through.
- In GitHub → Settings → Secrets and variables → Actions → Variables, adds `API_BASE_URL` = the Render URL **before** merging. After the new demo works, deletes the `SUPERHERO_API_TOKEN` secret.

**Acceptance criteria**

- Nothing user-related is in `localStorage` any more (DevTools → Application is empty except the token in `sessionStorage`).
- Wrong password shows an error; a new account can register and sign in.
- After Log out, opening `/user/info/heroes`, `/user/search`, `/battle` or `/hero-info/...` by URL goes to `/login`.
- Favourites, selected hero, power-ups and battle history survive a page reload and a sign-in from another browser.
- The built bundle contains no SuperHero API token (`grep` over `dist/` finds nothing).
- With the API stopped, the login page shows the waking-up/unavailable message instead of hanging silently.
- After merge, the live demo on GitHub Pages registers, signs in, saves favourites and logs out against the Render API.
- After ≥15 min idle the first visit shows the waking-up message and works once the API is up.
- All existing checks green.

---

## Stage 4. Progression and leaderboard

**Claude does**

- Battles are resolved **on the server** (`POST /api/battles` returns the opponent the server picked, `POST /api/battles/{id}/fight` takes the chosen hero and power-ups; the server adds the random bonus and saves the result, see [ADR 0010](adr/0010-server-side-battles.md)). Otherwise a leaderboard could be faked from the browser.
- XP per battle (more for a win), levels from XP, power-up rewards decided by the server.
- `GET /api/leaderboard` (top 10 by XP; public: display name, level, wins, no emails); a leaderboard page in Angular; level shown in the header.
- Migration for the new columns; tests for battle rules and XP.
- Three PRs: the API, the front end, then removal of the old client-side battle endpoints.

**Roman does**

- Agrees the rules first (XP per win/loss, level thresholds, what is shown publicly). Claude proposes them in the PR description before coding.

**Acceptance criteria**

- Sending a fake "win" from DevTools does not change XP (only server-resolved battles count).
- XP and level update after each battle and survive reload.
- The leaderboard shows the top 10, no emails, and works signed out (or signed in only, as agreed).
- Tests cover win/loss XP, level thresholds and power-up spending.

---

## Stage 5. README and CV

**Claude does**

- README: architecture diagram (Pages → Render API → Neon / SuperHero API), how to run everything locally, the honest free-tier note, updated Problems & solutions, new screenshot.
- Proposes the CV line for the `superheroes` project in chat first (no invented facts; text agreed before any edit of `00-Resume`), then a PR to `00-Resume` and a new PDF export on Roman's Mac.

**Roman does**

- Approves the CV text, merges, exports the PDF.

**Acceptance criteria**

- A new developer can run the full stack from the README with `docker compose up` + `npm start`.
- README facts match the code and the measured numbers.
- The CV links to the live demo and the repo and states only what was built.

---

## Deferred findings from the stage 1 review

Found in the audit of the stage 1 PR and left for later stages on purpose:

- **Stage 2:** done in the stage 2 PR: client IP from `True-Client-IP` (the last `X-Forwarded-For` hop on Render is a Cloudflare address), `SizeLimit` on the hero cache, `Retry-After` and a ProblemDetails body on 429 answers.
- **Stage 3:** validation errors keyed by field everywhere (`heroId`, `title`, …, not one `hero`/`battle`/`powerup` key), so the front end can show them next to the inputs; one helper for validation problems; one constant for the hero id range; validate `heroId` as a number in `POST /api/me/battles` too.
- **Stage 4:** the 50-favourites cap can be passed by 1–2 with parallel requests (make it atomic if it matters); rename `add_powerfull` (a typo carried over from the front end) while the data is still small.
- **CI, any stage:** `dotnet format --verify-no-changes`, NuGet lock files with `--locked-mode`, a coverage gate for the API like the front end's 90%.
- **Low priority:** login for an unknown email answers faster than for a known one (no hashing), but registration's 409 already reveals whether an email exists.
