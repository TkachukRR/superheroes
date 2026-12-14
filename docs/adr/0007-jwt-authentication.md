# ADR 0007: Authentication with short-lived JWT access tokens

- Status: accepted
- Date: 2026-12-14

## Context

The front end (`tkachukrr.github.io`) and the API (`*.onrender.com`) are on different sites. Today the "auth" is a flag in `localStorage` (see [ADR 0005](0005-dotnet-api-backend.md)).

## Decision

- **Register / login:** `POST /api/auth/register`, `POST /api/auth/login` with email + password. The server checks ordinary email syntax and a minimum password length. The old demo validators in `custom.validators.ts` are **not** reused: `maxLengthAfterAt(5)` rejects common addresses such as `user@gmail.com`.
- **Passwords:** hashed with ASP.NET Core Identity's `PasswordHasher` (PBKDF2); never stored or logged in plain text.
- **Token:** a signed JWT (HS256, key from `Jwt__SigningKey`, ≥32 bytes) with `sub`, `email`, `exp` = **1 hour** (the same session length as today). No refresh token.
- **Transport:** `Authorization: Bearer` header added by an Angular `HttpInterceptor`. The token is kept in `sessionStorage` (lost when the tab closes).
  - Why not an httpOnly cookie: the API and the front end are cross-site, so the cookie would be a third-party cookie, which Safari blocks and Chrome may block. A cookie would need a custom domain for both, which is not free.
- **Logout:** the client deletes the token and navigates to `/login`. The server keeps a `token_version` per user and puts it in the JWT; `POST /api/auth/logout` increments it, so old tokens stop working (one indexed lookup per request; acceptable at demo traffic).
- **Guards:** `authGuard` goes on every protected route, including the children of `/user`; a 401 from the API sends the user to `/login`.
- **Abuse limits:** the built-in ASP.NET Core rate limiter on `/api/auth/*` (for example 5 login attempts per minute per IP). On Render every request arrives from Render's proxy, so the API uses the Forwarded Headers middleware and partitions by the client IP; otherwise all visitors would share one budget. Update (stage 2): on Render, `X-Forwarded-For` keeps whatever the client sent and adds Cloudflare hops, so its last hop is not the visitor. Render (through Cloudflare) sets `True-Client-IP` to the visitor's IP and overwrites a client-sent value, so the API reads that header (`Proxy:ClientIpHeader`). Confirmed on the deployed service in stage 2.
- **Demo access:** a "Try the demo" button logs into a shared demo account; its data is reset by the API on startup. Normal registration also works.
  - *Update (stage 1):* the demo account has no password at all. `POST /api/auth/demo` returns a token for it, and password login to it is refused, so there are no public credentials. Logout from the demo account does not increment its token version, because that would sign out every visitor; the client just drops its token.

## Consequences

- A token in `sessionStorage` can be read by an XSS bug; Angular escapes templates by default and the app renders no user HTML. Accepted for a demo.
- No refresh flow: after 1 hour the user signs in again (the same as now).
- The `localStorage` user store and the auto-registration of `111/111` are removed in stage 3.
