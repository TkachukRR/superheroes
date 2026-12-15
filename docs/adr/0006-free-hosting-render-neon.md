# ADR 0006: Free hosting: Render for the API, Neon for PostgreSQL, GitHub Pages for the front end

- Status: accepted
- Date: 2026-12-14
- Prices and limits checked on 2026-12-14 on each vendor's own page (links below). They change often: re-check before stage 2.

## Context

We need a host that runs a Docker container with the .NET API and a PostgreSQL database, both free **with no payment card**, for a portfolio demo that gets a few visits a day.

## Options checked

### API host (Docker container)

| Host | Card needed | Free resources | Idle behaviour / cold start | Verdict |
|---|---|---|---|---|
| [Render](https://render.com/docs/free) free web service | No (the free-tier page asks for one only to pay overage) | 750 instance-hours/month per workspace; Frankfurt region available | Spins down after **15 min** without inbound traffic; spin-up takes **about 1 min** (vendor's figure), the browser sees a Render loading page | **Chosen** |
| [Railway](https://docs.railway.com/pricing/free-plan) Free plan (after 30-day trial) | No | $5 of usage/month, ≤0.5 GB RAM per service, 1 project, 3 services, region picked by Railway, no custom domain for containers | Sleeps after 5–10 min without outbound traffic, wakes on the next request; wake time not published | Fallback. Account verification is automatic and depends on GitHub account age/activity; unverified accounts get a limited trial with restricted outbound network, which would break the SuperHero API proxy |
| [Back4App Containers](https://back4app.com/pricing/container-as-a-service) free | No | 0.25 shared CPU, 256 MB RAM, 100 GB transfer, US region only | Sleep/time limits not stated on the pricing page | Rejected: 256 MB is tight for ASP.NET Core + EF Core, US only, limits unclear |
| [Koyeb](https://www.koyeb.com/docs/faqs/pricing) free instance | **Yes** (card required, $29 pre-authorisation hold) | 512 MB, 0.1 vCPU | Scale to zero | Rejected: card |
| Fly.io, Google Cloud Run, Azure Container Apps, Oracle Cloud | **Yes** | – | – | Rejected: card |

### PostgreSQL

| Database | Card needed | Free limits | Idle behaviour | Verdict |
|---|---|---|---|---|
| [Neon](https://neon.com/docs/introduction/free-plan) Free | No ([FAQ](https://neon.com/faqs/managed-postgres-databases-free-tier)) | 1 GB storage per project, 100 CU-hours/month per project, no time limit | Scales to zero after **5 min** (fixed on Free); resumes in **a few hundred milliseconds** ([docs](https://neon.com/docs/introduction/scale-to-zero)) | **Chosen** |
| [Render Postgres](https://render.com/docs/free) free | No | 1 GB | Database **expires 30 days** after creation, deleted after a 14-day grace period; no backups | Rejected: expires |
| [Supabase](https://supabase.com/docs/guides/platform/free-project-pausing) Free | No | – | Project is **paused** after a week of low activity; resuming is manual in the dashboard | Rejected: a demo visited once a fortnight would be down |
| Railway Postgres (Free plan) | No | 0.5 GB volume, sleeps when idle | Shares the $5 credit with the API | Fallback together with Railway |

### Front end

Stays on **GitHub Pages** (current `deploy.yml`), free, no change of host. Only the API base URL is added at build time.

### Front end and API on one server?

Also free: the API could serve the built Angular app from `wwwroot` in the same Render service. Rejected for this demo:

- the whole service sleeps, so after idle the visitor sees Render's loading page for about a minute instead of the app; on Pages the app opens at once and shows a "waking up" message ([ADR 0008](0008-cold-start-warm-up.md));
- the Lighthouse scores in the README (performance 97–98) would not hold on a cold start;
- the front end would go down with the API (crash, or free hours used up).

What it would give: one origin (no CORS, JWT could be an httpOnly cookie) and one deploy. A separate Render static site does not help with cookies: `onrender.com` is on the Public Suffix List, so two subdomains are still different sites; that needs a custom domain, which is not free.

## Decision

- API: Render free web service, Docker runtime, region Frankfurt, deployed from `master` (Render builds the `api/Dockerfile`).
- Database: Neon Free, region AWS Frankfurt (`eu-central-1`), the same region as the API.
- Front end: GitHub Pages, as now. CORS on the API allows only `https://tkachukrr.github.io` (and `http://localhost:4200` in development).
- No permanent keep-alive pinger: Neon's 100 CU-hours do not cover a database that is awake 24/7 (≈744 h/month at 0.25 CU = 186 CU-hours), and an honest cold start is fine for a demo. See [ADR 0008](0008-cold-start-warm-up.md).

## What "cold start" means here

The first visitor after ≥15 min of silence waits for Render to start the container, .NET to start and Neon to resume.

Measured on 2026-12-15 (free Render instance in Frankfurt, Neon Free in Frankfurt), `GET /health/ready` from a client in Europe:

| | Samples | Time |
|---|---|---|
| Cold (≥19 min idle) | 4 | 24.0 s, 24.0 s, 24.4 s, 28.9 s |
| Warm (right after a cold call) | 20 | 0.22–0.99 s, median ≈0.4 s |

A fifth cold sample was discarded: a demo visitor had woken the API. So the real cold start is about 25–30 s, well under Render's "up to a minute".

## Consequences

- The first request after idle is slow (≈25–30 s measured). Mitigated by warm-up and an honest note in the UI and README ([ADR 0008](0008-cold-start-warm-up.md)).
- Render suspends all free services for the rest of the month if the 750 hours, the outbound bandwidth or the build minutes run out; at demo traffic this is unlikely.
- Render may suspend a free service with unusually high outbound traffic; the SuperHero API proxy caches responses ([ADR 0009](0009-superhero-api-proxy.md)).
- Neon storage (≤1 GB) is far above what the demo needs (users, favourites, battles).
- If Render changes its free tier, the fallback is Railway Free (no code change, the same Docker image).
