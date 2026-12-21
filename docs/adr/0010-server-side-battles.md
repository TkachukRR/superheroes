# ADR 0010: Battles, XP and the leaderboard on the server

- Status: accepted (the owner agreed the rules on 2026-12-22)
- Date: 2026-12-22

## Context

Until stage 4 the browser rolled the battle and sent the result, so anyone could send a "win". A leaderboard built on that would mean nothing.

## Decision

- **Two requests per battle.** `POST /api/battles` returns the opponent the server picked; `POST /api/battles/{id}/fight` takes the hero and the power-ups to spend, and returns the result. One request would be simpler, but the player would have to spend power-ups before seeing the opponent.
- **The opponent waits.** A user has at most one unfought battle (`pending_battles`), and a reload returns the same one, so nobody can look for a weaker opponent. Heroes with an unknown stat are never picked.
- **The server trusts only ids.** It reads the hero's stats from the SuperHero API (cached), not from the request or the saved favourites, whose JSON came from the client.
- **One transaction** deletes the waiting battle, spends the power-ups, stores the result, the rewards and the XP. A repeated request finds no waiting battle and gets 409.
- **Rules** (`BattleRules.cs`): the sum of six stats, +10 per power-up, plus a random 0–100 for each side. A win gives 30 XP and 0–3 power-ups, a draw 15 XP, a loss 10 XP. Level *n* starts at 50·n·(n−1) XP: 100, 300, 600, 1000, … The level is calculated, not stored.
- **`GET /api/leaderboard` is public**: top 10 by XP with name, level, XP and wins. The shared demo account is left out. A player who registered without a name got the part of the email before "@", so the leaderboard shows "Player *id*" instead.

## Consequences

- Battles from before stage 4 stay in the history and give no XP: their results came from the browser.
- The old `POST /api/me/battles`, `POST /api/me/powerups` and `POST /api/me/powerups/use` stay until the front end uses the new endpoints, because the API is deployed first. They never add XP or wins, but until they are removed a client can still give itself power-ups.
- Visitors of the shared demo account share one waiting battle: if one fights it first, the other gets 409 and the page starts a new battle.
- A script can still play many battles, limited to 60 requests a minute per IP. That is acceptable for a demo.
