import type { Thing, Usual } from "./types";

const STOP = new Set([
  "the", "and", "with", "of", "a", "our", "we", "have", "has", "ran", "run", "out", "low",
  "on", "some", "more", "need", "buy", "get", "please", "for", "add", "list", "pack",
  "sainsburys", "sainsbury", "taste", "difference", "organic", "british", "loose", "free", "range",
]);

export function toks(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/s$/, "")) // crude singularise
    .filter((w) => w.length > 2 && !STOP.has(w));
}

export interface ProductMatch {
  found: boolean;
  /** Where the match came from: a clustered "thing" (rich), or the raw order history (fallback). */
  source?: "things" | "history";
  /** id of the matched thing (for frequency lookup); absent for history-only matches. */
  id?: string;
  thing?: string;
  product?: { name: string; size?: string; lastPrice?: string };
  /** Current Sainsbury's price + Nectar price + product URL, if matched to the catalogue. */
  currentPrice?: string;
  nectarPrice?: string;
  sku?: string;
  behaviour?: Thing["behaviour"];
  intervalDays?: number | null;
  /** The usual amount they buy — use as the default add quantity. */
  typicalQty?: string;
  lastBought?: string;
  timesBought?: number;
  alternatives?: string[];
}

/**
 * A query phrase sits in "descriptor position" inside a product name when it
 * follows an "in"/"with" qualifier — e.g. "olive oil" in "Mackerel Fillets in
 * Olive Oil", or "tomato sauce" in "Beans in Tomato Sauce". Those describe the
 * dressing, not the product, so they must NOT count as a match for that query.
 */
export function isDescriptorMatch(variantName: string, qWords: string[]): boolean {
  const lower = variantName.toLowerCase();
  const m = /\b(in|with)\b/.exec(lower);
  if (!m) return false;
  const after = lower.slice(m.index);
  return qWords.every((w) => after.includes(w));
}

/** Same conservative subset test used for things, applied to a single product name. */
function nameMatchTier(qSet: Set<string>, q: string[], name: string): number {
  const nt = toks(name);
  if (nt.length === 0) return 0;
  const ntSet = new Set(nt);
  if (nt.every((w) => qSet.has(w))) return 3;   // product name fully named in query
  if (q.every((w) => ntSet.has(w)) && !isDescriptorMatch(name, q)) return 2; // query fully inside product name
  return 0;
}

/**
 * Map a free-text term ("washing up liquid", "extra virgin olive oil") to the
 * specific product the household usually buys, using the clustered "things".
 *
 * CONSERVATIVE on purpose: only a genuine concept alignment counts as a match.
 * A loose single-word overlap (e.g. "olive oil" vs "Black olives") must NOT
 * match — better to return found:false so the caller adds a generic item.
 *
 * A thing matches when either:
 *   - every word of the thing's name is in the query  ("Olive oil" ⊆ "extra virgin olive oil"), or
 *   - every word of the query is in the thing's name  ("milk" ⊆ "Semi-skimmed milk"), or
 *   - every word of the query is in one of its variant names (brand/specific terms).
 * Ranked by tier, then by how often it's bought.
 */
export function findMyProduct(query: string, things: Thing[], usuals: Usual[] = []): ProductMatch {
  const q = toks(query);
  if (q.length === 0) return { found: false };
  const qSet = new Set(q);

  let best: { thing: Thing; tier: number } | null = null;
  for (const t of things) {
    const tt = toks(t.thing);
    if (tt.length === 0) continue;
    const ttSet = new Set(tt);

    let tier = 0;
    // Tier 3: thing name fully named in query ("Olive oil" ⊆ "extra virgin olive oil").
    // Guard: a SINGLE-word thing must not swallow a longer query whose extra word
    // changes the product class — "fabric conditioner" ≠ hair "Conditioner",
    // "almond milk" ≠ "Milk". Require the query to be just that noun in that case.
    if (tt.every((w) => qSet.has(w)) && (tt.length >= 2 || q.length <= 1)) tier = 3;
    else if (q.every((w) => ttSet.has(w))) tier = 2;       // query fully inside thing name
    else if (t.variants.some((v) => {
      const vt = new Set(toks(v.name));
      return q.every((w) => vt.has(w)) && !isDescriptorMatch(v.name, q);
    })) tier = 1;

    if (tier === 0) continue;
    if (!best || tier > best.tier || (tier === best.tier && t.timesBought > best.thing.timesBought)) {
      best = { thing: t, tier };
    }
  }
  // Fallback: the clustered "things" didn't match, so search the FULL raw order
  // history (every product ever bought — broader than the clustered subset).
  if (!best) {
    let bestU: { u: Usual; tier: number } | null = null;
    for (const u of usuals) {
      const tier = nameMatchTier(qSet, q, u.name);
      if (tier === 0) continue;
      if (!bestU || tier > bestU.tier || (tier === bestU.tier && u.timesBought > bestU.u.timesBought)) {
        bestU = { u, tier };
      }
    }
    if (bestU) {
      const u = bestU.u;
      return {
        found: true,
        source: "history",
        thing: u.name,
        product: { name: u.name, size: u.quantity, lastPrice: u.lastPrice },
        behaviour: undefined,
        intervalDays: u.intervalDays ?? null,
        typicalQty: "1",
        lastBought: u.lastBought,
        timesBought: u.timesBought,
        alternatives: [],
      };
    }
    return { found: false };
  }

  const t = best.thing;
  const pref =
    t.preferred ??
    (t.variants[0] ? { name: t.variants[0].name, size: t.variants[0].size, lastPrice: t.variants[0].lastPrice } : undefined);

  return {
    found: true,
    source: "things",
    id: t.id,
    thing: t.thing,
    product: pref ? { name: pref.name, size: pref.size, lastPrice: pref.lastPrice } : undefined,
    currentPrice: t.preferred?.currentPrice,
    nectarPrice: t.preferred?.nectarPrice,
    sku: t.preferred?.sku,
    behaviour: t.behaviour,
    intervalDays: t.intervalDays,
    typicalQty: t.typicalQty || "1",
    lastBought: t.lastBought,
    timesBought: t.timesBought,
    alternatives: t.variants.slice(0, 3).map((v) => v.name),
  };
}
