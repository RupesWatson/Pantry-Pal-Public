import { toks } from "./productMatch";

type Raw = { n: string; s: string; p: string; np: string; u: string; t: string };
type Indexed = Raw & { _t: Set<string> };

export interface CatalogueProduct {
  name: string;
  sku?: string;
  currentPrice?: string;
  nectarPrice?: string;
  pricePerUnit?: string;
}

let index: Indexed[] | null = null;
let bySku: Map<string, Indexed> = new Map();
let loading: Promise<Indexed[]> | null = null;

/** Lazy-load the catalogue index once (≈156KB gzipped), then keep it in memory. */
async function load(): Promise<Indexed[]> {
  if (index) return index;
  if (loading) return loading;
  loading = (async () => {
    try {
      const res = await fetch("/data/catalogue.json", { cache: "default" });
      const data = (await res.json()) as { items: Raw[] };
      index = (data.items ?? []).map((it) => ({ ...it, _t: new Set(toks(`${it.n} ${it.t || ""}`)) }));
      bySku = new Map(index.filter((it) => it.s).map((it) => [it.s, it]));
    } catch {
      index = [];
    }
    return index;
  })();
  return loading;
}

export interface PriceInfo { price?: string; nectarPrice?: string; pricePerUnit?: string }

/** Price for a list item — by exact sku first, then by a confident name match. */
export async function priceFor(sku?: string, name?: string): Promise<PriceInfo | null> {
  await load();
  const it = sku ? bySku.get(sku) : undefined;
  if (it) return { price: it.p || undefined, nectarPrice: it.np || undefined, pricePerUnit: it.u || undefined };
  if (name) {
    const m = await matchCatalogue(name);
    if (m) return { price: m.currentPrice, nectarPrice: m.nectarPrice, pricePerUnit: m.pricePerUnit };
  }
  return null;
}

/** Parse a "£2.45" string to a number (or null). */
export function parsePrice(p?: string): number | null {
  if (!p) return null;
  const m = /(\d+(?:\.\d+)?)/.exec(p);
  return m ? parseFloat(m[1]!) : null;
}

const toResult = (it: Indexed): CatalogueProduct => ({
  name: it.n,
  sku: it.s || undefined,
  currentPrice: it.p || undefined,
  nectarPrice: it.np || undefined,
  pricePerUnit: it.u || undefined,
});

/**
 * Search the full Sainsbury's catalogue for a free-text query. Ranks by how many
 * query words appear in the product name, favouring concise full matches.
 * Returns up to `limit` products (best first).
 */
export async function searchCatalogue(query: string, limit = 8): Promise<CatalogueProduct[]> {
  const items = await load();
  const q = [...new Set(toks(query))];
  if (q.length === 0) return [];
  const scored: { it: Indexed; score: number }[] = [];
  for (const it of items) {
    let shared = 0;
    for (const t of q) if (it._t.has(t)) shared++;
    if (shared === 0) continue;
    const full = shared === q.length ? 2 : 0; // all query words present
    const score = shared * 3 + full - it._t.size * 0.04; // prefer concise full matches
    scored.push({ it, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => toResult(s.it));
}

/**
 * Best CONFIDENT catalogue match for a single item (every query word present in
 * the product name), or null. Used to attach a real SKU/price to recipe
 * ingredients so they can be added to the basket exactly.
 */
export async function matchCatalogue(name: string): Promise<CatalogueProduct | null> {
  const items = await load();
  const q = [...new Set(toks(name))];
  if (q.length === 0) return null;
  let best: Indexed | null = null;
  let bestSize = Infinity;
  for (const it of items) {
    let all = true;
    for (const t of q) if (!it._t.has(t)) { all = false; break; }
    if (!all) continue;
    if (it._t.size < bestSize) { bestSize = it._t.size; best = it; } // shortest full match = most specific-yet-clean
  }
  return best ? toResult(best) : null;
}
