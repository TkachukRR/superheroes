# ADR 0008: Hide the free-tier cold start with a warm-up call and an honest message

- Status: accepted
- Date: 2026-12-14

## Context

The API sleeps after 15 min without traffic and takes about a minute to wake; the database sleeps after 5 min and wakes in hundreds of ms ([ADR 0006](0006-free-hosting-render-neon.md)). A visitor (often a recruiter) should not see a dead login button.

## Decision

- The API has two endpoints without auth:
  - `GET /health` – the process is up (no database call);
  - `GET /health/ready` – also runs `SELECT 1` against Postgres, so it wakes Neon too.
- The front end calls `/health/ready` **as soon as the app starts** (fire-and-forget, not blocking bootstrap), so the server wakes while the visitor is still reading the login page.
- The login page shows a status line while the API is not ready: "Waking up the free server, this can take up to a minute". The login button stays enabled; the request waits.
- HTTP timeouts on the client are long enough for a cold start (90 s for the first call).
- The README says plainly that the API runs on a free tier and sleeps when idle.
- **No** scheduled pinger (GitHub Actions cron or external uptime monitor) to keep it awake: it would use Neon's monthly compute and Render's hours, and it hides the real behaviour.

## Consequences

- The first visit after idle still waits up to ~1 min, but the visitor sees why.
- Measured in stage 2: a cold start takes about 25–30 s, a warm `/health/ready` 0.2–1 s ([ADR 0006](0006-free-hosting-render-neon.md#what-cold-start-means-here)).
