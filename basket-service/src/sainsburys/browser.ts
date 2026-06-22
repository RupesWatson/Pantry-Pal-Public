import { chromium, type Browser, type BrowserContext, type Locator } from "playwright";

import { config } from "../config.js";
import { actionPause, typeDelay } from "../pacing.js";

/**
 * Launch a Chromium context tuned to look like an ordinary UK desktop browser.
 * None of this defeats serious bot-detection — combined with the human pacing
 * in pacing.ts it just lowers the odds of the account being flagged for the
 * obvious "machine-speed, headless-fingerprint" reasons.
 */
export async function launchContext(): Promise<{
  browser: Browser;
  context: BrowserContext;
}> {
  const browser = await chromium.launch({
    headless: config.headless,
    args: ["--disable-blink-features=AutomationControlled"],
  });
  const context = await browser.newContext({
    locale: "en-GB",
    timezoneId: "Europe/London",
    viewport: { width: 1366, height: 900 },
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
      "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  });
  // Hide the most obvious automation tell. This callback runs in the browser
  // page context (not Node), where `navigator` exists.
  await context.addInitScript(() => {
    // @ts-expect-error browser global, not present in the Node type lib
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });
  return { browser, context };
}

/** Click with a human-like pause beforehand. */
export async function humanClick(locator: Locator): Promise<void> {
  await actionPause();
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  await locator.click();
}

/** Type into a field character-by-character with randomised delays. */
export async function humanType(locator: Locator, text: string): Promise<void> {
  await actionPause();
  await locator.click();
  await locator.fill(""); // clear any prefill
  await locator.pressSequentially(text, { delay: typeDelay() });
}
