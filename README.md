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

## Getting started

Each part has its own README and `.env.example`:

- **Web:** [`web/README.md`](web/README.md) — `cd web && npm install && npm run dev`
  (UI only; AI features need the env vars in `web/.env.example`, run via `vercel dev`).
- **Basket service:** [`basket-service/README.md`](basket-service/README.md) —
  needs your own Sainsbury's login + a shared API key in `basket-service/.env`.

No secrets are committed — copy each `.env.example` to `.env` and fill in your own.

## ⚠️ A note on the basket service

`basket-service/` automates a logged-in Sainsbury's session with a real browser.
That may breach Sainsbury's terms of service, and you use it at your own risk. It
is paced to behave like a human and stops once items are in the basket (it never
checks out for you). It's here as a personal-project / learning exercise.

## License

Personal project, shared for reference. No warranty.
