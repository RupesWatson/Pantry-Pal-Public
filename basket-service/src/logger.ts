import { appendFileSync } from "node:fs";
import { resolve } from "node:path";

import { config } from "./config.js";

function ts(): string {
  return new Date().toISOString();
}

export const log = {
  info(msg: string, meta?: unknown): void {
    console.log(`[${ts()}] INFO  ${msg}`, meta ?? "");
  },
  warn(msg: string, meta?: unknown): void {
    console.warn(`[${ts()}] WARN  ${msg}`, meta ?? "");
  },
  error(msg: string, meta?: unknown): void {
    console.error(`[${ts()}] ERROR ${msg}`, meta ?? "");
  },
};

/**
 * Append a selector-drift event to the dedicated log. Called whenever a
 * preferred (role/text) locator misses and we fall back, or when nothing
 * matches at all. Tail this file to learn when Sainsbury's HTML changes.
 */
export function logSelectorDrift(entry: {
  label: string;
  outcome: string;
  missed: string[];
  url?: string;
}): void {
  const line =
    JSON.stringify({
      time: ts(),
      label: entry.label,
      outcome: entry.outcome,
      missed: entry.missed,
      url: entry.url,
    }) + "\n";
  try {
    appendFileSync(resolve(process.cwd(), config.selectorDriftLog), line);
  } catch (err) {
    log.error("failed to write selector-drift log", err);
  }
  // Mirror to stderr so it is also visible in container logs.
  log.warn(`selector-drift: ${entry.label} -> ${entry.outcome}`, entry.missed);
}
