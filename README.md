# Pantry Pal

A personal **Sainsbury's shopping assistant**. Snap your fridge and pantry, get
an AI meal plan and a consolidated shopping list, see which of your regulars are
**due to reorder**, spot the week's **offers** on things you actually buy, and
fill your basket — driven by an agentic assistant you can talk or type to.

This repo contains the two halves of the project:

| Folder | What it is | Stack | Runs on |
|---|---|---|---|
| [`web/`](web/) | The app you use — UI, meal planner, shopping list, offers, assistant | Vite + React + TypeScript (+ serverless API functions) | Vercel |
| [`basket-service/`](basket-service/) | Headless browser that fills the real Sainsbury's basket | Node + Fastify + Playwright | Your own machine / a VPS |

The web app calls the basket service over HTTP (its URL + a shared key are config
in the web app's environment). The two are deployed independently.

```
┌────────────┐   meal plan / list / offers     ┌──────────────────┐
│   web/     │ ──────────────────────────────▶ │  Claude (API)    │
│ (browser)  │                                  └──────────────────┘
│            │   "add these items"             ┌──────────────────┐
│            │ ──────────────────────────────▶ │ basket-service/  │ ─▶ Sainsbury's
└────────────┘   (VITE_BASKET_API_URL)          │ (Playwright)     │
                                                 └──────────────────┘
```

## Sample data, not real data

The committed product data under `web/public/data/*.json` and
`basket-service/seed/*.seed.json` is **synthetic sample data** — generic staples,
not anyone's real purchase history. The real version is built from your own
receipts at runtime (and kept out of git). So the app runs and demos out of the
box, but with made-up products.

## Setup

The repo runs as a **demo** out of the box (sample data) and becomes a real
assistant once you add your own keys. No secrets are committed — copy each
`.env.example` and fill in your own.

### 1. Web app + AI — needs an Anthropic API key

The meal planner, kitchen scan, recipes and the assistant call Claude through
serverless functions (`web/api/*`). A plain `npm run dev` serves the **UI only**
— the `/api` routes need `vercel dev` or a Vercel deploy.

```bash
cd web
npm install
cp .env.example .env.local        # set ANTHROPIC_API_KEY
npx vercel dev                    # runs the app + the /api functions
# — or deploy to Vercel and set ANTHROPIC_API_KEY in the project's env vars
```

With just `ANTHROPIC_API_KEY`, **everything except the live Sainsbury's basket
works** on the bundled sample data — planning, recipes, the assistant, reorder
insights, offers, pricing and totals. (You'll see a "Demo mode" banner until a
basket service is connected.)

### 2. Basket service — *optional*, to fill a real Sainsbury's trolley

A separate Playwright service that logs into **your own** Sainsbury's account and
puts items in the basket (it never checks out — see the warning below).

```bash
cd basket-service
npm install && npx playwright install chromium
cp .env.example .env              # SERVICE_API_KEY + SAINSBURYS_EMAIL / SAINSBURYS_PASSWORD
npm start                         # serves on http://localhost:8080
```

Then point the web app at it by setting these in the web env:

```
VITE_BASKET_API_URL=http://localhost:8080        # or your hosted URL
VITE_BASKET_API_KEY=<same value as SERVICE_API_KEY>
```

### 3. Your own data — *optional*

The committed product data is **synthetic** (fake products + SKUs), so even with
a basket service connected the sample items won't map to real Sainsbury's
products. To use it for your real shop, feed in your own receipts/orders and
regenerate the seed files under `web/public/data/` (and `basket-service/seed/`).

> **TL;DR** — an Anthropic key gets you the full AI + demo experience in minutes.
> A working *personal* shopper additionally needs the basket service hosted, your
> Sainsbury's login, and your own product data.

## ⚠️ A note on the basket service

`basket-service/` automates a logged-in Sainsbury's session with a real browser.
That may breach Sainsbury's terms of service, and you use it at your own risk. It
is paced to behave like a human and stops once items are in the basket (it never
checks out for you). It's here as a personal-project / learning exercise.

## License

Personal project, shared for reference. No warranty.
