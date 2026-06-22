# Pantry Pal — web

A browser-based **Sainsbury's shopping assistant**. Upload photos of your fridge
and pantry, get a 5-day meal plan and a consolidated shopping list, compare
recipes, chat with an AI assistant, and **build your Sainsbury's basket as you
go** — all from a web page. Built so a non-technical user can just open a URL.

### Workspace

A sidebar app shell with four views plus a docked AI assistant:

- **Kitchen** — photo upload → Claude lists what you already have.
- **Plan** — brief + seasonal nudges → a Mon–Fri plan; tick 2–3 recipes to
  **compare** them side by side.
- **Shopping list** — built from the plan; add items to the basket one at a time
  (**as you go**) or all at once. Added items are marked.
- **Basket** — what you've added this session, plus **Refresh from Sainsbury's**
  to read your real live trolley (items, prices, total).
- **Assistant** (right rail) — a **fully agentic** Claude chat that can plan,
  build the list, compare recipes, answer questions, and add to the live basket
  via tool-use. Tools run client-side, so long basket actions aren't bound by
  the serverless timeout.

Companion to the Expo mobile app (`pantry-pal-mobile`) and the Playwright basket
backend (`pantry-pal-basket-service`). It reuses the same Claude prompts and
talks to the same basket service.

## How it works

```
Browser (this app, deployed on Vercel)
  ├─ /api/analyze-pantry      ─┐  Vercel serverless functions.
  ├─ /api/generate-plan        │  ANTHROPIC_API_KEY lives here, server-side —
  ├─ /api/build-shopping-list ─┘  the browser never sees it.
  └─ POST {basket service}/basket/build   ← called DIRECTLY (see note)
```

Three steps:

1. **Scan kitchen** — take/upload up to 8 photos (downscaled in-browser before
   upload); Claude lists what you already have. Editable; fully skippable.
2. **Plan week** — optional brief + seasonal nudges → a distinct Mon–Fri plan.
3. **Shop** — turn the plan into a shopping list, tick off what you have, then
   **Fill Sainsbury's basket**. It stops before checkout; you review and pay.

**Why the basket call goes direct (not through a serverless function):** a basket
build runs a real browser at human speed and can take minutes — longer than a
Vercel serverless function is allowed to run. So the browser calls the basket
service directly. The service must allow this origin via CORS (set `CORS_ORIGIN`
there). The `VITE_BASKET_API_KEY` is therefore visible in the browser bundle —
acceptable for a private, personal-use site; the sensitive Sainsbury's
credentials never leave the basket server.

## Local development

```bash
cd pantry-pal-web
npm install
cp .env.example .env        # fill in the values below
```

Two ways to run locally:

- **UI only** (`npm run dev`, port 5173) — fast HMR, but the `/api/*` functions
  don't run, so the AI steps won't work. Fine for layout/styling work.
- **Full stack** with the Vercel CLI so the serverless functions run too:

  ```bash
  npm i -g vercel
  vercel dev                # serves the app + /api/* on http://localhost:3000
  ```

Set in `.env` (and in the Vercel dashboard for production):

| Var | Where | Purpose |
| --- | ----- | ------- |
| `ANTHROPIC_API_KEY` | server | Claude key (never exposed to the browser) |
| `ANTHROPIC_MODEL` | server | optional, defaults to `claude-sonnet-4-6` |
| `VITE_BASKET_API_URL` | client | deployed basket service URL |
| `VITE_BASKET_API_KEY` | client | matches the basket service `SERVICE_API_KEY` |

## Deploy (Vercel)

```bash
vercel            # first run links/creates the project
vercel --prod
```

Then in the Vercel dashboard → Settings → Environment Variables, add the four
vars above. Vercel auto-detects Vite (build `npm run build`, output `dist`) and
compiles `api/*.ts` to serverless functions. `vercel.json` raises the function
timeout to 60s for the Claude vision call.

Finally, on the **basket service**, set `CORS_ORIGIN` to this app's deployed URL
(e.g. `https://your-web-app.vercel.app`) so only it can call the basket API.

## Notes

- No login/auth — keep the URL private (this was a deliberate choice for a
  personal, single-household app). Add a gate later if needed.
- State (scanned items, plan, list) is stored in the browser's `localStorage`;
  nothing is sent anywhere except the AI analysis and the basket fill.
- The Sainsbury's automation carries the same ToS risk documented in the basket
  service README — automating a logged-in session may breach their terms.
