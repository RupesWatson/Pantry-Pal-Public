import { formatDaysSince, formatInterval } from "./cadence";
import { isDescriptorMatch, toks } from "./productMatch";
import type { OfferItem, ShoppingSource, Thing } from "./types";

const DAY = 86_400_000;

/**
 * Categories where stocking up on an offer makes sense (non-perishable / household).
 * the household tends to buy household + cupboard items mainly WHEN they're on offer, so an
 * offer in one of these categories that we already buy is always worth surfacing —
 * even if it isn't strictly "due" yet. Fresh categories (Produce, Dairy, Meat,
 * Bakery, Seafood) are bought to need, so a bare category match there is noise.
 */
const STOCK_UP = new Set(["Household", "Pantry", "Condiments", "Beverages", "Snacks", "Frozen", "Spices"]);

export type OfferRelevance =
  | "recommended" // we buy this AND (due / a stock-up staple) — propose adding
  | "regular"     // we buy this exact-ish product, but not pressing
  | "category"    // we don't buy this product, but it's a category we stock up in
  | "none";       // not relevant — hidden

export interface OfferSaving {
  amount: number;  // £ off vs standard
  pct: number;     // % off
  text: string;    // "Save £1.00 (50%)"
  offer: number;   // numeric offer price
}

export interface OfferMatch {
  offer: OfferItem;
  relevance: OfferRelevance;
  /** The household "thing" this offer belongs to, if matched. */
  thing?: Thing;
  /** Whether that thing is due (or overdue) to reorder. */
  due: boolean;
  saving?: OfferSaving;
  /** Human one-liner explaining why it's surfaced. */
  reason: string;
}

export interface OfferBuckets {
  recommended: OfferMatch[]; // on offer + you're due / you stock up on these
  regular: OfferMatch[];     // on offer + you buy these (your call)
  category: OfferMatch[];    // on offer in a category you stock up in
}

function parsePrice(p?: string): number | null {
  if (!p) return null;
  const m = /(\d+(?:\.\d+)?)/.exec(p.replace(/[, ]/g, ""));
  return m ? parseFloat(m[1]!) : null;
}

function savingOf(offer: OfferItem): OfferSaving | undefined {
  const std = parsePrice(offer.standardPrice);
  const now = parsePrice(offer.offerPrice) ?? parsePrice(offer.nectarPrice);
  if (now == null) return undefined;
  if (std == null || std <= now) return { amount: 0, pct: 0, offer: now, text: "" };
  const amount = std - now;
  const pct = Math.round((amount / std) * 100);
  return { amount, pct, offer: now, text: `Save £${amount.toFixed(2)} (${pct}%)` };
}

/**
 * Find the household "thing" an offered product belongs to. Mirrors the
 * conservative subset rule used elsewhere: the offer is "ours" when the thing's
 * concept name appears inside the product name, when a variant we've bought
 * shares the product's tokens, or when the query (thing) sits inside the offer
 * name. Descriptor-position phrases ("in olive oil") never count.
 */
function findThingForOffer(offerName: string, things: Thing[]): Thing | undefined {
  const o = toks(offerName);
  if (o.length === 0) return undefined;
  const oSet = new Set(o);

  let best: { thing: Thing; tier: number } | null = null;
  for (const t of things) {
    const tt = toks(t.thing);
    if (tt.length === 0) continue;
    const ttSet = new Set(tt);

    let tier = 0;
    // Thing concept fully present in the offer name ("Toilet roll" ⊆ "Andrex … Toilet Rolls").
    // Single-word things must not swallow a broader offer (guard as in productMatch).
    if (tt.every((w) => oSet.has(w)) && (tt.length >= 2 || o.length <= 1)) tier = 3;
    // A specific variant we've bought shares the offer's tokens (either direction).
    else if (
      t.variants.some((v) => {
        const vt = toks(v.name);
        const vSet = new Set(vt);
        const sub = o.every((w) => vSet.has(w)) || (vt.length > 0 && vt.every((w) => oSet.has(w)));
        return sub && !isDescriptorMatch(v.name, o) && !isDescriptorMatch(offerName, vt);
      })
    ) tier = 2;
    // Offer name fully inside the thing concept ("Olive oil" thing, offer "Olive oil 500ml").
    else if (o.every((w) => ttSet.has(w))) tier = 1;

    if (tier === 0) continue;
    if (!best || tier > best.tier || (tier === best.tier && t.timesBought > best.thing.timesBought)) {
      best = { thing: t, tier };
    }
  }
  return best?.thing;
}

function daysSince(lastBought?: string, now = new Date()): number | null {
  if (!lastBought) return null;
  const t = new Date(lastBought + "T00:00:00").getTime();
  if (isNaN(t)) return null;
  return Math.floor((now.getTime() - t) / DAY);
}

/** Is this thing due (or close to due) to reorder? Looser than the strict 0.85
 *  used for the weekly shop — being on offer lowers the bar to stock up early. */
function isDue(thing: Thing, now: Date): boolean {
  if (thing.behaviour === "staple") return true;
  const ds = daysSince(thing.lastBought, now);
  if (ds == null || !thing.intervalDays || thing.intervalDays <= 0) return false;
  return ds / thing.intervalDays >= 0.6;
}

/**
 * Classify the week's offers against what the household buys.
 * Returns three buckets, each sorted best-first (biggest, most relevant saving).
 */
export function matchOffers(
  offers: OfferItem[],
  things: Thing[],
  opts: { now?: Date; dismissed?: Set<string> } = {}
): OfferBuckets {
  const now = opts.now ?? new Date();
  const dismissed = opts.dismissed ?? new Set<string>();
  const stockUpCats = new Set(things.filter((t) => STOCK_UP.has(t.category)).map((t) => t.category));

  const out: OfferMatch[] = [];
  for (const offer of offers) {
    const key = offer.sku || offer.name.toLowerCase();
    if (dismissed.has(key)) continue;

    const saving = savingOf(offer);
    const thing = findThingForOffer(offer.name, things);

    let relevance: OfferRelevance = "none";
    let due = false;
    let reason = "";

    if (thing) {
      due = isDue(thing, now);
      const ds = daysSince(thing.lastBought, now);
      const cadence = formatInterval(thing.intervalDays);
      const last = ds != null ? `last bought ${formatDaysSince(ds)}` : "";
      const stockUp = STOCK_UP.has(thing.category);
      if (due || (stockUp && thing.behaviour !== "occasional")) {
        relevance = "recommended";
        reason = [due ? "due to reorder" : "you stock up on these", cadence, last].filter(Boolean).join(" · ");
      } else {
        relevance = "regular";
        reason = ["you buy this", cadence, last].filter(Boolean).join(" · ");
      }
    } else if (offer.category && stockUpCats.has(offer.category)) {
      relevance = "category";
      reason = `on offer in ${offer.category} — a category you stock up in`;
    }

    if (relevance === "none") continue;
    if (saving?.text) reason = `${saving.text} · ${reason}`;
    else if (offer.offerText) reason = `${offer.offerText} · ${reason}`;

    out.push({ offer, relevance, thing, due, saving, reason });
  }

  const sortKey = (m: OfferMatch) => (m.due ? 1000 : 0) + (m.saving?.pct ?? 0) + (m.thing ? m.thing.timesBought : 0);
  const cmp = (a: OfferMatch, b: OfferMatch) => sortKey(b) - sortKey(a);

  return {
    recommended: out.filter((m) => m.relevance === "recommended").sort(cmp),
    regular: out.filter((m) => m.relevance === "regular").sort(cmp),
    category: out.filter((m) => m.relevance === "category").sort(cmp),
  };
}

/** Turn an offer match into a shopping-list draft item (tagged as an offer). */
export function offerToListItem(m: OfferMatch): {
  name: string; category?: string; quantity?: string; sku?: string; source: ShoppingSource;
} {
  return {
    name: m.offer.name,
    category: m.thing?.category ?? m.offer.category ?? "Other",
    quantity: m.thing?.typicalQty && m.thing.typicalQty !== "1" ? m.thing.typicalQty : undefined,
    sku: m.offer.sku ?? m.thing?.preferred?.sku,
    source: "offer",
  };
}
