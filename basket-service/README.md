# Pantry Pal — Sainsbury's basket service

A small Node.js backend that takes a Pantry Pal shopping list and, in a headless
browser, logs into **your** Sainsbury's account, searches each item, adds the
best match to **your** basket, and then **stops**. You review and check out
yourself.

The Pantry Pal mobile app can't run a headless browser, so this lives as a
separate service the app calls over HTTP.

---

## ⚠️ Terms-of-Service risk — read before using

This service automates a **logged-in** Sainsbury's session with your own
credentials. Automating a logged-in session is **very likely a breach of
Sainsbury's Terms of Service / website terms of use**, even though it only
touches your own account and stops before checkout.

Possible consequences include:

- Sainsbury's **rate-limiting, locking, or banning your account**.
- Bot-detection challenges (CAPTCHA / step-up verification) that this service
  **cannot** solve, causing runs to fail.
- The flow breaking whenever Sainsbury's changes their site (see
  [Selector drift](#selector-drift)).

**Mitigations built in:** the browser is paced to act like a human — randomised
delays between every click and keystroke, longer randomised gaps between items,
a realistic UK desktop user-agent/locale, and sequential (never parallel)
item processing. This **reduces** the chance of being flagged; it does **not**
make automation compliant or undetectable.

**You accept this risk.** Use your own account only. Don't run it at high volume.
There is no warranty.

---

## Persistent session

The service keeps **one warm, logged-in browser session** (single-user dev
model) in `src/sainsburys/sessionManager.ts`. Logging in once and reusing the
session is faster for "build as you go" and gentler on bot-detection than
re-logging-in per request. All page work is serialised through a lock, and the
session auto-closes after `SESSION_IDLE_MS` (default 10 min) of inactivity; the
next request transparently re-launches and logs in.

## Endpoints

All require `x-api-key: <SERVICE_API_KEY>` when `SERVICE_API_KEY` is set.

| Method & path | Purpose |
| ------------- | ------- |
| `POST /basket/build` | Add a whole list in one go (bulk). |
| `POST /basket/add` | Add one or a few items incrementally ("as you go"), keeping the session warm. Same body/response shape as `/basket/build`. |
| `GET /basket` | Read the live trolley: `{ ok, basket:{ items:[{title,quantity?,price?,url?}], total?, count, url } }`. |
| `POST /session/login` | Warm up / verify the logged-in session ahead of time. `{ ok, status }` or `202` for 2FA. |
| `GET /session/status` | Cheap status (does NOT log in): `{ ok, status:{ loggedIn, busy, lastUsedAt, idleMs } }`. |
| `GET /health` | Liveness. |

### `POST /basket/build`

```jsonc
{
  "userId": "optional-opaque-id",        // used by the prod secrets vault
  "items": [
    { "name": "whole milk", "category": "Dairy" },
    { "name": "free range eggs" }
  ],
  "credentials": {                        // optional; vault is the fallback
    "email": "you@example.com",
    "password": "..."
  }
}
```

```jsonc
{
  "userId": "optional-opaque-id",        // used by the prod secrets vault
  "items": [
    { "name": "whole milk", "category": "Dairy" },
    { "name": "free range eggs" }
  ],
  "credentials": {                        // optional; vault is the fallback
    "email": "you@example.com",
    "password": "..."
  }
}
```

Responses:

| Status | Body | Meaning |
| ------ | ---- | ------- |
| `200`  | `{ ok, summary:{total,matched,failed}, results:[…], basketUrl }` | Done. Each result: `{ item, matched, matchedTitle?, sainsburysProductUrl?, error? }` |
| `202`  | `{ ok:false, needsTwoFactor:true, message }` | 2FA / device check hit — surfaced to caller; can't auto-complete |
| `400`  | `{ ok:false, error, details? }` | Bad body / no credentials available |
| `401`  | `{ ok:false, error }` | Bad `x-api-key`, or login rejected |
| `500`  | `{ ok:false, error }` | Unexpected failure |

It **never** proceeds to checkout. `basketUrl` is where the user finishes.

---

## Local setup (Playwright-friendly environment)

You need **Node 20+** and a place Playwright can run a real Chromium. Your
Windows dev machine is fine for this — Playwright supports Windows natively.

```bash
cd pantry-pal-basket-service
npm install                      # installs deps; postinstall fetches Chromium
npx playwright install chromium  # run explicitly if the postinstall was skipped

cp .env.example .env             # then edit .env
```

Fill in `.env`:

- `SERVICE_API_KEY` — any long random string; the app sends it as `x-api-key`.
- `SAINSBURYS_EMAIL` / `SAINSBURYS_PASSWORD` — your login (dev mode only).
- `ANTHROPIC_API_KEY` — optional; enables the Claude tie-breaker for ambiguous
  product matches. Without it, the service just takes the first result.

Run it:

```bash
npm run dev      # watch mode
# or
npm run start
```

Watch the browser while you debug by setting `HEADLESS=false` in `.env`.

> **Tip — log in by hand first.** Before the first automated run, log into
> sainsburys.co.uk once in a normal browser on a machine you trust and tick
> "remember this device". That clears the device-verification (2FA) step so the
> service doesn't immediately hit the `202 needsTwoFactor` wall.

### Tests

```bash
npm test
```

The integration test (`test/search.test.ts`) replays a **recorded HAR fixture**
(`test/fixtures/sainsburys-search.har`) via Playwright's `routeFromHAR` and
exercises the real selector + matching logic. **No live network calls**, so it's
CI-safe. The fixture is hand-authored synthetic HTML — never commit a HAR
captured from a real logged-in session (`*.live.har` is gitignored).

---

## Credentials & the vault

Credentials are resolved by a **vault** (`src/vault/`) so the long-term path
never needs plaintext creds on the wire:

- **`VAULT_MODE=env`** (default, dev / single user) — reads `SAINSBURYS_*` from
  `.env`, or uses creds sent in the request body as a fallback.
- **`VAULT_MODE=secrets`** (prod) — `src/vault/secretsVault.ts` is a **stubbed
  interface with a TODO**. Implement `getCredentials(userId)` against a real
  secrets store (Fly secrets + encrypted per-user row, Cloudflare KV, AWS/GCP
  Secrets Manager, …) so each user's creds are fetched server-side by id.

Never commit `.env`. Never log plaintext credentials.

---

## Selector drift

Sainsbury's HTML changes without notice. Every locator is resolved in
preference order — `getByRole` / `getByText` first, then `data-test-id`, then
CSS (`src/sainsburys/selectors.ts`). Whenever a preferred selector misses and we
fall back — or nothing matches at all — the event is appended to
**`selector-drift.log`** (JSON lines) and mirrored to stderr. Tail that file to
learn when the site changed and which selector to update.

> The exact selectors here are **best-effort guesses** at Sainsbury's current
> markup. Expect to update them — the drift log tells you which ones.

---

## Deploy

Vercel and Cloudflare Workers **cannot run Playwright** — use a container host.

### Fly.io (recommended)

```bash
fly launch --no-deploy          # or edit the provided fly.toml
fly secrets set \
  SERVICE_API_KEY=... \
  SAINSBURYS_EMAIL=... \
  SAINSBURYS_PASSWORD=... \
  ANTHROPIC_API_KEY=...         # optional
fly deploy
```

The `Dockerfile` builds from the official Playwright image (Chromium + libs
preinstalled). `fly.toml` requests 1 GB RAM (headless Chromium's practical
floor) and scales to zero when idle.

### Small VPS (Docker)

```bash
docker build -t pantrypal-basket .
docker run -d --restart unless-stopped -p 8080:8080 --env-file .env \
  --shm-size=1g pantrypal-basket
```

`--shm-size=1g` avoids Chromium crashes from the default small `/dev/shm`.
Put it behind a TLS-terminating reverse proxy (Caddy/nginx/Traefik) and keep
`SERVICE_API_KEY` set so the endpoint isn't open.

---

## How it works

```
POST /basket/build
  └─ validate body (zod) + check x-api-key
  └─ vault.getCredentials(userId, bodyCreds?)
  └─ launch Chromium (anti-automation flags, UK locale, human pacing)
  └─ login: cookie banner → Log in → email/password → submit
        ├─ 2FA detected      → 202 needsTwoFactor (stop)
        └─ creds rejected    → 401 login_failed (stop)
  └─ for each item (sequential, human-paced):
        goto /gol-ui/SearchResults/{query}
        read top 3 product tiles → strong match? else Claude tie-breaker
        click "Add" once
  └─ return summary + basketUrl   (NEVER checkout)
```

Single-file map of `src/`:

- `index.ts` — Fastify server + `/health`.
- `routes/basket.ts` — endpoint: auth, validation, vault, response shaping.
- `config.ts` — `.env` loader + typed config.
- `vault/` — `CredentialVault` interface, env vault, secrets stub.
- `sainsburys/browser.ts` — Chromium launch + human click/type helpers.
- `sainsburys/session.ts` — cookie banner, login, 2FA detection.
- `sainsburys/search.ts` — per-item search, tile matching, add-to-basket.
- `sainsburys/tiebreaker.ts` — optional Claude product disambiguation.
- `sainsburys/selectors.ts` — resilient locator resolver + drift logging.
- `sainsburys/buildBasket.ts` — orchestrates the full flow.
- `pacing.ts` — randomised human-like delays.
