import type { Locator, Page } from "playwright";

import type { ItemResult, ShoppingItem } from "../types.js";
import { log } from "../logger.js";
import { actionPause } from "../pacing.js";
import { humanClick } from "./browser.js";
import { acceptCookies } from "./session.js";
import { resolveFirst, resolveOptional, SelectorDriftError } from "./selectors.js";
import { pickBestMatch } from "./tiebreaker.js";

function desiredCount(quantity?: string): number {
  if (!quantity) return 1;
  const m = /^\s*(\d+)\s*$/.exec(quantity); // only a plain integer multiplies; "500g" → 1
  return m ? Math.min(12, Math.max(1, parseInt(m[1]!, 10))) : 1;
}

function productUrlFrom(url: string): string {
  return url.startsWith("http") ? url : `https://www.sainsburys.co.uk${url}`;
}

export function searchUrl(query: string): string {
  return `https://www.sainsburys.co.uk/gol-ui/SearchResults/${encodeURIComponent(query)}`;
}

const MAX_CANDIDATES = 3;

export interface Candidate {
  index: number;
  title: string;
  productUrl: string;
  tile: Locator;
}

/** All product tiles on the current search-results page. */
function productTiles(page: Page): Locator {
  // Preference order is handled by resolveFirst when we need a single element;
  // for the list we accept either the test-id or the known grid class.
  return page.locator(
    "[data-testid='product-tile'], [data-test-id='product-tile'], .pt, article.product"
  );
}

/** Pull the title + product URL out of a single tile. */
async function readCandidate(tile: Locator, index: number): Promise<Candidate | null> {
  const link = await resolveOptional(
    tile,
    "product-tile-title-link",
    [
      { tier: "role", desc: "link (first)", build: (s) => s.getByRole("link") },
      { tier: "testid", desc: "[data-testid*='description']", build: (s) => s.locator("[data-testid*='description'] a, a[data-testid*='description']") },
      { tier: "css", desc: ".pt__info__description a", build: (s) => s.locator(".pt__info__description a, a.pt__link") },
    ],
    { timeout: 3000 }
  );
  if (!link) return null;
  const title = ((await link.textContent().catch(() => "")) ?? "").trim();
  let href = (await link.getAttribute("href").catch(() => "")) ?? "";
  if (href && href.startsWith("/")) href = `https://www.sainsburys.co.uk${href}`;
  if (!title) return null;
  return { index, title, productUrl: href, tile };
}

function normalise(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Does the title plausibly contain all significant words of the item name? */
function strongMatch(itemName: string, title: string): boolean {
  const words = normalise(itemName).split(" ").filter((w) => w.length > 2);
  if (words.length === 0) return true;
  const t = normalise(title);
  return words.every((w) => t.includes(w));
}

/**
 * Find the best-matching product for an item on the current search page.
 * Exposed (not just used internally) so the HAR-based test can exercise the
 * selector + matching logic without performing a real "Add".
 *
 * Returns null when there are no results or no reasonable match.
 */
export async function findBestMatch(
  page: Page,
  itemName: string
): Promise<Candidate | null> {
  const tiles = productTiles(page);
  // Wait for at least one tile, or bail if the search returned nothing.
  try {
    await tiles.first().waitFor({ state: "attached", timeout: 8000 });
  } catch {
    log.info(`no product tiles for "${itemName}"`);
    return null;
  }

  const count = Math.min(await tiles.count(), MAX_CANDIDATES);
  const candidates: Candidate[] = [];
  for (let i = 0; i < count; i++) {
    const c = await readCandidate(tiles.nth(i), i);
    if (c) candidates.push(c);
  }
  if (candidates.length === 0) return null;

  // Fast path: first result is an obvious match.
  if (strongMatch(itemName, candidates[0]!.title)) return candidates[0]!;

  // Ambiguous — let Claude break the tie among the top candidates.
  const chosen = await pickBestMatch(
    itemName,
    candidates.map((c) => c.title)
  );
  if (chosen === -1) {
    log.info(`Claude judged no candidate a match for "${itemName}"`);
    return null;
  }
  if (chosen !== null && candidates[chosen]) return candidates[chosen]!;

  // No tie-breaker available / inconclusive: default to the first result.
  return candidates[0]!;
}

/**
 * Search for one item and click its "Add" button once. Never throws — failures
 * are captured in the returned ItemResult so one bad item doesn't abort the run.
 */
export async function addItemToBasket(
  page: Page,
  item: ShoppingItem
): Promise<ItemResult> {
  const query = item.category ? `${item.name}` : item.name;
  try {
    await page.goto(searchUrl(query), { waitUntil: "domcontentloaded" });

    const match = await findBestMatch(page, item.name);
    if (!match) {
      return { item: item.name, matched: false, error: "no matching product found" };
    }

    // The "Add" control lives inside the chosen tile.
    const addBtn = await resolveFirst(
      match.tile,
      "product-add-button",
      [
        { tier: "role", desc: "button name=/^add/i", build: (s) => s.getByRole("button", { name: /^add( to (trolley|basket))?$/i }) },
        { tier: "role", desc: "button name=/add/i", build: (s) => s.getByRole("button", { name: /add/i }) },
        { tier: "testid", desc: "[data-testid*='add-button']", build: (s) => s.locator("[data-testid*='add-button'], [data-test-id*='add']") },
        { tier: "css", desc: "button.add", build: (s) => s.locator("button.add, .pt__button button") },
      ],
      { url: page.url() }
    );

    await humanClick(addBtn);
    await actionPause();

    log.info(`added: ${item.name} -> ${match.title}`);
    return {
      item: item.name,
      matched: true,
      matchedTitle: match.title,
      sainsburysProductUrl: match.productUrl || undefined,
    };
  } catch (err) {
    const msg =
      err instanceof SelectorDriftError
        ? `selector drift: ${err.message}`
        : err instanceof Error
          ? err.message
          : String(err);
    log.warn(`failed to add "${item.name}": ${msg}`);
    return { item: item.name, matched: false, error: msg };
  }
}

/**
 * Add an item by navigating straight to its product page (item.url) and
 * clicking "Add" — exact, no search. Falls back to a name search if the
 * product page can't be added. Honours a numeric quantity by incrementing.
 */
export async function addByUrl(page: Page, item: ShoppingItem): Promise<ItemResult> {
  if (!item.url) return addItemToBasket(page, item);
  const productUrl = productUrlFrom(item.url);
  const count = desiredCount(item.quantity);
  try {
    await page.goto(productUrl, { waitUntil: "domcontentloaded" });
    await acceptCookies(page);

    const titleLoc = await resolveOptional(
      page,
      "product-page-title",
      [
        { tier: "role", desc: "heading (h1)", build: (s) => s.getByRole("heading", { level: 1 }) },
        { tier: "css", desc: "h1", build: (s) => s.locator("h1") },
      ],
      { timeout: 8000, url: page.url() }
    );
    const matchedTitle = ((await titleLoc?.textContent().catch(() => "")) ?? "").trim() || item.name;

    const addBtn = await resolveFirst(
      page,
      "product-add-button",
      [
        { tier: "role", desc: "button name=/^add( to (trolley|basket))?$/i", build: (s) => s.getByRole("button", { name: /^add( to (trolley|basket))?$/i }) },
        { tier: "role", desc: "button name=/add/i", build: (s) => s.getByRole("button", { name: /add/i }) },
        { tier: "testid", desc: "[data-testid*='add-button']", build: (s) => s.locator("[data-testid*='add-button'], [data-test-id*='add']") },
        { tier: "css", desc: "button.add", build: (s) => s.locator("button.add, .pt__button button") },
      ],
      { url: page.url() }
    );
    await humanClick(addBtn);
    await actionPause();

    // Increment to the desired count (Add becomes a − qty + stepper).
    if (count > 1) {
      const inc = await resolveOptional(
        page,
        "product-qty-increment",
        [
          { tier: "role", desc: "button name=/increase|add one more|plus/i", build: (s) => s.getByRole("button", { name: /increase|add one more|plus/i }) },
          { tier: "css", desc: "[aria-label*='increase' i], [data-testid*='increment']", build: (s) => s.locator("[aria-label*='increase' i], [aria-label*='add one' i], [data-testid*='increment'], button[data-testid*='plus']") },
        ],
        { timeout: 4000, url: page.url() }
      );
      if (inc) {
        for (let i = 1; i < count; i++) { await humanClick(inc); await actionPause(); }
      } else {
        log.warn(`couldn't find quantity stepper for "${item.name}" — left at 1`);
      }
    }

    log.info(`added by url: ${item.name} ×${count} (${matchedTitle})`);
    return { item: item.name, matched: true, matchedTitle, sainsburysProductUrl: productUrl };
  } catch (err) {
    const msg =
      err instanceof SelectorDriftError ? `selector drift: ${err.message}` : err instanceof Error ? err.message : String(err);
    log.warn(`add-by-url failed for "${item.name}" (${msg}) — falling back to search`);
    return addItemToBasket(page, item);
  }
}
