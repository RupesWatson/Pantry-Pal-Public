import type { Browser, BrowserContext, Page } from "playwright";

import type { Credentials, ItemResult, ShoppingItem } from "../types.js";
import { config } from "../config.js";
import { log } from "../logger.js";
import { itemPause } from "../pacing.js";
import { launchContext } from "./browser.js";
import { login, type LoginOutcome } from "./session.js";
import { addByUrl, addItemToBasket } from "./search.js";
import { readBasket, type LiveBasket } from "./basketRead.js";

export interface SessionStatus {
  loggedIn: boolean;
  busy: boolean;
  lastUsedAt: number | null;
  idleMs: number | null;
}

/**
 * Holds ONE persistent logged-in Sainsbury's browser session (single-user dev
 * model). Logging in once and keeping the session warm is both faster for
 * "build as you go" and gentler on bot-detection than re-logging-in per action.
 *
 * - All page-driving work is serialised through `withLock` so two requests
 *   never drive the same page concurrently.
 * - The session auto-closes after `SESSION_IDLE_MS` of inactivity; the next
 *   request transparently re-launches and logs in.
 */
class SessionManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private loggedIn = false;
  private lastUsedAt: number | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private locked = false;

  status(): SessionStatus {
    return {
      loggedIn: this.loggedIn,
      busy: this.locked,
      lastUsedAt: this.lastUsedAt,
      idleMs: this.lastUsedAt ? Date.now() - this.lastUsedAt : null,
    };
  }

  /** Serialise an operation against the single live page. */
  private withLock<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      this.locked = true;
      try {
        return await fn();
      } finally {
        this.locked = false;
        this.touch();
      }
    });
    // Keep the chain alive regardless of this op's success.
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private touch(): void {
    this.lastUsedAt = Date.now();
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      log.info("session idle — closing browser");
      void this.close();
    }, config.sessionIdleMs);
    this.idleTimer.unref?.();
  }

  private async ensureBrowser(): Promise<Page> {
    if (this.page && !this.page.isClosed()) return this.page;
    log.info("launching persistent browser session");
    const { browser, context } = await launchContext();
    this.browser = browser;
    this.context = context;
    this.page = await context.newPage();
    this.loggedIn = false;
    return this.page;
  }

  /**
   * Make sure we are logged in, launching the browser if needed. Returns the
   * login outcome so callers can surface a 2FA prompt.
   */
  ensureLoggedIn(creds: Credentials): Promise<LoginOutcome> {
    return this.withLock(async () => {
      const page = await this.ensureBrowser();
      if (this.loggedIn && !page.isClosed()) return "ok";
      const outcome = await login(page, creds);
      this.loggedIn = outcome === "ok";
      return outcome;
    });
  }

  /** Add items to the live basket using the warm session. */
  addItems(creds: Credentials, items: ShoppingItem[]): Promise<{ outcome: LoginOutcome; results: ItemResult[] }> {
    return this.withLock(async () => {
      const page = await this.ensureBrowser();
      if (!this.loggedIn || page.isClosed()) {
        const outcome = await login(page, creds);
        this.loggedIn = outcome === "ok";
        if (outcome !== "ok") return { outcome, results: [] };
      }
      const results: ItemResult[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i]!;
        // Exact add by product URL when we have it; else search by name.
        results.push(item.url ? await addByUrl(page, item) : await addItemToBasket(page, item));
        if (i < items.length - 1) await itemPause();
      }
      return { outcome: "ok" as const, results };
    });
  }

  /** Read the live trolley using the warm session (logging in if needed). */
  getBasket(creds: Credentials): Promise<{ outcome: LoginOutcome; basket: LiveBasket | null }> {
    return this.withLock(async () => {
      const page = await this.ensureBrowser();
      if (!this.loggedIn || page.isClosed()) {
        const outcome = await login(page, creds);
        this.loggedIn = outcome === "ok";
        if (outcome !== "ok") return { outcome, basket: null };
      }
      return { outcome: "ok" as const, basket: await readBasket(page) };
    });
  }

  async close(): Promise<void> {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.loggedIn = false;
    this.lastUsedAt = null;
    const ctx = this.context;
    const br = this.browser;
    this.page = null;
    this.context = null;
    this.browser = null;
    await ctx?.close().catch(() => {});
    await br?.close().catch(() => {});
  }
}

/** Single shared session for the whole process (single-user dev model). */
export const session = new SessionManager();
