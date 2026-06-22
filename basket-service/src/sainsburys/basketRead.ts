import type { Page } from "playwright";

import { log } from "../logger.js";
import { BASKET_URL } from "./session.js";
import { resolveOptional } from "./selectors.js";

export interface LiveBasketLine {
  title: string;
  quantity?: string;
  price?: string;
  url?: string;
}

export interface LiveBasket {
  items: LiveBasketLine[];
  total?: string;
  count: number;
  url: string;
}

/**
 * Scrape the live Sainsbury's trolley. Best-effort: selectors are guesses at
 * the gol-ui trolley markup and will need tuning on the first real run — misses
 * are recorded in selector-drift.log. Returns whatever it can read.
 */
export async function readBasket(page: Page): Promise<LiveBasket> {
  await page.goto(BASKET_URL, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => {});

  const rows = page.locator(
    "[data-testid='trolley-item'], [data-test-id='trolley-item'], .trolley-item, li.pt--trolley, [data-testid*='trolley'][role='listitem']"
  );

  const items: LiveBasketLine[] = [];
  let count = 0;
  try {
    await rows.first().waitFor({ state: "attached", timeout: 6000 });
    count = await rows.count();
  } catch {
    log.info("trolley appears empty or markup not recognised");
  }

  for (let i = 0; i < Math.min(count, 100); i++) {
    const row = rows.nth(i);

    const titleLoc = await resolveOptional(row, "trolley-item-title", [
      { tier: "role", desc: "link", build: (s) => s.getByRole("link") },
      { tier: "testid", desc: "[data-testid*='description']", build: (s) => s.locator("[data-testid*='description'], .pt__info__description") },
    ]);
    const title = ((await titleLoc?.textContent().catch(() => "")) ?? "").trim();
    if (!title) continue;

    let url = (await titleLoc?.getAttribute("href").catch(() => "")) ?? "";
    if (url && url.startsWith("/")) url = `https://www.sainsburys.co.uk${url}`;

    const qtyLoc = await resolveOptional(row, "trolley-item-qty", [
      { tier: "css", desc: "input[type=number], [data-testid*='quantity']", build: (s) => s.locator("input[type='number'], [data-testid*='quantity']") },
    ]);
    const quantity =
      (await qtyLoc?.inputValue().catch(() => undefined)) ??
      ((await qtyLoc?.textContent().catch(() => ""))?.trim() || undefined);

    const priceLoc = await resolveOptional(row, "trolley-item-price", [
      { tier: "testid", desc: "[data-testid*='price']", build: (s) => s.locator("[data-testid*='price'], .pt__cost, .pricing") },
    ]);
    const price = ((await priceLoc?.textContent().catch(() => "")) ?? "").trim() || undefined;

    items.push({ title, quantity, price, url: url || undefined });
  }

  const totalLoc = await resolveOptional(page, "trolley-total", [
    { tier: "text", desc: "/estimated total|trolley total|order total/i", build: (s) => s.getByText(/estimated total|trolley total|order total|subtotal/i) },
    { tier: "testid", desc: "[data-testid*='total']", build: (s) => s.locator("[data-testid*='total'], [data-test-id*='total']") },
  ]);
  let total = ((await totalLoc?.textContent().catch(() => "")) ?? "").trim() || undefined;
  if (total) {
    const m = /£\s?\d+(?:\.\d{2})?/.exec(total);
    if (m) total = m[0].replace(/\s/g, "");
  }

  log.info(`read basket: ${items.length} line(s)${total ? `, total ${total}` : ""}`);
  return { items, total, count: items.length, url: BASKET_URL };
}
