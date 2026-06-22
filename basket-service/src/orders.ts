import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { log } from "./logger.js";

// Personal order history lives in a local JSON file on the main PC. It is
// gitignored (never committed) — it's the user's own purchase data.
const FILE = resolve(process.cwd(), "data", "orders.json");
// Committed seed built from the user's real receipts (product data only).
const SEED = resolve(process.cwd(), "seed", "usuals.seed.json");

export interface ParsedItem {
  name: string;
  category?: string;
  quantity?: string;
  price?: string;
}

export interface Usual {
  name: string;
  category: string;
  quantity?: string;
  lastPrice?: string;
  timesBought: number;
  lastSeen: number;
}

interface Store {
  usuals: Usual[];
  receiptsImported: number;
}

function seedFromFile(): Store {
  try {
    const seed = JSON.parse(readFileSync(SEED, "utf8")) as {
      items?: Array<{ name: string; category?: string; size?: string; lastPrice?: string; timesBought?: number }>;
    };
    const usuals: Usual[] = (seed.items ?? []).map((i) => ({
      name: i.name,
      category: i.category || "Other",
      quantity: i.size || undefined,
      lastPrice: i.lastPrice || undefined,
      timesBought: i.timesBought || 1,
      lastSeen: 0,
    }));
    log.info(`seeded ${usuals.length} usuals from usuals.seed.json`);
    return { usuals, receiptsImported: 0 };
  } catch {
    return { usuals: [], receiptsImported: 0 };
  }
}

function load(): Store {
  try {
    return JSON.parse(readFileSync(FILE, "utf8")) as Store;
  } catch {
    // No saved history yet — start from the committed seed (the user's receipts).
    return seedFromFile();
  }
}

function persist(store: Store): void {
  try {
    mkdirSync(dirname(FILE), { recursive: true });
    writeFileSync(FILE, JSON.stringify(store, null, 2));
  } catch (err) {
    log.error("failed to write orders.json", err);
  }
}

function key(name: string): string {
  return name.trim().toLowerCase();
}

/** Most-bought first. */
export function getUsuals(): Usual[] {
  return load().usuals.sort((a, b) => b.timesBought - a.timesBought || b.lastSeen - a.lastSeen);
}

/** Merge a receipt's items into the usuals, bumping counts + freshness. */
export function mergeItems(items: ParsedItem[]): Usual[] {
  const store = load();
  const byKey = new Map(store.usuals.map((u) => [key(u.name), u]));
  const now = Date.now();

  for (const it of items) {
    if (!it?.name || !it.name.trim()) continue;
    const k = key(it.name);
    const existing = byKey.get(k);
    if (existing) {
      existing.timesBought += 1;
      existing.lastSeen = now;
      if (it.price) existing.lastPrice = it.price;
      if (it.quantity) existing.quantity = it.quantity;
      if (it.category) existing.category = it.category;
    } else {
      byKey.set(k, {
        name: it.name.trim(),
        category: it.category ?? "Other",
        quantity: it.quantity,
        lastPrice: it.price,
        timesBought: 1,
        lastSeen: now,
      });
    }
  }

  store.usuals = [...byKey.values()];
  store.receiptsImported += 1;
  persist(store);
  log.info(`merged ${items.length} items; ${store.usuals.length} usuals total`);
  return getUsuals();
}

/** Remove a usual by name. Returns the remaining list. */
export function removeUsual(name: string): Usual[] {
  const store = load();
  store.usuals = store.usuals.filter((u) => key(u.name) !== key(name));
  persist(store);
  return getUsuals();
}
