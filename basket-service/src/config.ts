import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Tiny zero-dependency .env loader. Loads `.env` (then `.env.local`, which
 * wins) from the project root into process.env without overwriting vars that
 * are already set in the real environment (so Fly/VPS secrets take priority).
 */
function loadEnvFile(file: string): void {
  let raw: string;
  try {
    raw = readFileSync(resolve(process.cwd(), file), "utf8");
  } catch {
    return; // file is optional
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile(".env");
loadEnvFile(".env.local");

function num(name: string, fallback: number): number {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  return v.toLowerCase() === "true" || v === "1";
}

export const config = {
  port: num("PORT", 8080),
  host: process.env.HOST ?? "0.0.0.0",
  serviceApiKey: process.env.SERVICE_API_KEY ?? "",
  // Allowed browser origin for the web app (CORS). "*" by default; set to the
  // deployed web app URL to lock it down.
  corsOrigin: process.env.CORS_ORIGIN ?? "*",

  vaultMode: (process.env.VAULT_MODE ?? "env") as "env" | "secrets",
  sainsburys: {
    email: process.env.SAINSBURYS_EMAIL ?? "",
    password: process.env.SAINSBURYS_PASSWORD ?? "",
  },

  headless: bool("HEADLESS", true),
  // How long a persistent logged-in browser session stays alive while idle
  // before it is closed (and the next request re-logs-in). Default 10 min.
  sessionIdleMs: num("SESSION_IDLE_MS", 10 * 60 * 1000),
  pace: {
    minMs: num("PACE_MIN_MS", 400),
    maxMs: num("PACE_MAX_MS", 1200),
    itemMinMs: num("ITEM_DELAY_MIN_MS", 2500),
    itemMaxMs: num("ITEM_DELAY_MAX_MS", 6000),
    typeMinMs: num("TYPE_MIN_MS", 60),
    typeMaxMs: num("TYPE_MAX_MS", 180),
  },

  anthropic: {
    apiKey: process.env.ANTHROPIC_API_KEY ?? "",
    model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6",
  },

  selectorDriftLog: process.env.SELECTOR_DRIFT_LOG ?? "selector-drift.log",
} as const;

export type Config = typeof config;
