import type { Locator, Page } from "playwright";

import { logSelectorDrift } from "../logger.js";

export type Scope = Page | Locator;

/**
 * One way to find an element, in preference order. `tier` documents how robust
 * the strategy is — role/text strategies survive cosmetic markup changes far
 * better than CSS/test-id, so we always try them first and treat falling
 * through to a lower tier as drift worth logging.
 */
export interface Strategy {
  tier: "role" | "text" | "label" | "testid" | "css";
  desc: string;
  build: (scope: Scope) => Locator;
}

export class SelectorDriftError extends Error {
  constructor(
    public label: string,
    public missed: string[]
  ) {
    super(`No locator matched for "${label}". Tried: ${missed.join(" | ")}`);
    this.name = "SelectorDriftError";
  }
}

/**
 * Resolve the first strategy that attaches an element within `timeout`.
 *
 * - Strategies are tried in order, so put `getByRole`/`getByText` first and
 *   `data-test-id` / CSS fallbacks last.
 * - Every strategy that misses is recorded. If we only succeed via a fallback
 *   tier, that is logged as drift (the preferred selector broke). If nothing
 *   matches, we log and throw a SelectorDriftError.
 */
export async function resolveFirst(
  scope: Scope,
  label: string,
  strategies: Strategy[],
  opts: { timeout?: number; url?: string } = {}
): Promise<Locator> {
  const timeout = opts.timeout ?? 8000;
  // Split the timeout across attempts so a single missing selector can't eat
  // the whole budget.
  const per = Math.max(800, Math.floor(timeout / strategies.length));
  const missed: string[] = [];

  for (let i = 0; i < strategies.length; i++) {
    const s = strategies[i]!;
    const loc = s.build(scope).first();
    try {
      await loc.waitFor({ state: "attached", timeout: per });
      if (i > 0) {
        // We recovered, but only after the preferred strategy(ies) missed.
        logSelectorDrift({
          label,
          outcome: `recovered via ${s.tier}:${s.desc}`,
          missed,
          url: opts.url,
        });
      }
      return loc;
    } catch {
      missed.push(`${s.tier}:${s.desc}`);
    }
  }

  logSelectorDrift({ label, outcome: "NO MATCH", missed, url: opts.url });
  throw new SelectorDriftError(label, missed);
}

/**
 * Like resolveFirst but never throws — returns null when nothing matches.
 * Use for optional UI that may or may not appear (cookie banner, 2FA prompt).
 */
export async function resolveOptional(
  scope: Scope,
  label: string,
  strategies: Strategy[],
  opts: { timeout?: number; url?: string } = {}
): Promise<Locator | null> {
  try {
    return await resolveFirst(scope, label, strategies, opts);
  } catch {
    return null;
  }
}
