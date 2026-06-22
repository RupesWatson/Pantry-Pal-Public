import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright";

import { findBestMatch, searchUrl } from "../src/sainsburys/search.js";

const here = dirname(fileURLToPath(import.meta.url));
const HAR = resolve(here, "fixtures/sainsburys-search.har");

/**
 * Integration test that runs the real selector + matching logic against a
 * RECORDED HAR fixture. No live network calls — `routeFromHAR` replays the
 * fixture and aborts anything not in it, so this is safe for CI.
 */
describe("findBestMatch (HAR replay)", () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    await context.routeFromHAR(HAR, { notFound: "abort", update: false });
    page = await context.newPage();
  });

  afterAll(async () => {
    await browser?.close();
  });

  it("builds the expected search URL", () => {
    expect(searchUrl("whole milk")).toBe(
      "https://www.sainsburys.co.uk/gol-ui/SearchResults/whole%20milk"
    );
  });

  it("picks the first matching product card for 'milk'", async () => {
    await page.goto(searchUrl("milk"), { waitUntil: "domcontentloaded" });
    const match = await findBestMatch(page, "milk");

    expect(match).not.toBeNull();
    expect(match!.title).toMatch(/whole milk/i);
    expect(match!.productUrl).toBe(
      "https://www.sainsburys.co.uk/gol-ui/product/sainsburys-british-whole-milk-4-pint"
    );
  });

  it("returns null when the search has no product tiles", async () => {
    await page.goto(searchUrl("unobtanium"), { waitUntil: "domcontentloaded" });
    const match = await findBestMatch(page, "unobtanium");
    expect(match).toBeNull();
  });
});
