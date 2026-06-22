import { config } from "./config.js";

/** Random integer in [min, max]. */
export function randBetween(min: number, max: number): number {
  if (max <= min) return min;
  return Math.floor(min + Math.random() * (max - min + 1));
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Human-like pause between individual UI actions. Keeping the browser from
 * firing actions back-to-back is the main lever we have to look less like a
 * bot and reduce the chance of the account being flagged.
 */
export function actionPause(): Promise<void> {
  return sleep(randBetween(config.pace.minMs, config.pace.maxMs));
}

/** Longer, more variable pause between shopping items. */
export function itemPause(): Promise<void> {
  return sleep(randBetween(config.pace.itemMinMs, config.pace.itemMaxMs));
}

/** Per-character typing delay for use with Playwright's `type({ delay })`. */
export function typeDelay(): number {
  return randBetween(config.pace.typeMinMs, config.pace.typeMaxMs);
}
