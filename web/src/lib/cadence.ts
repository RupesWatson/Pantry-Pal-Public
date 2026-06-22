import type { Thing } from "./types";

const DAY = 86_400_000;

/** Merge the receipt-derived seed things with the user's manually-remembered
 * cupboard items. A manual item with the same name overrides the seed one. */
export function combineThings(seed: Thing[], manual: Thing[]): Thing[] {
  const byName = new Map<string, Thing>();
  for (const t of seed) byName.set(t.thing.toLowerCase(), t);
  for (const t of manual) byName.set(t.thing.toLowerCase(), t);
  return [...byName.values()];
}

export interface Reorder {
  thing: Thing;
  /** Days since the last purchase of any variant. */
  daysSince: number;
  /** Days until predicted next purchase (negative = overdue). */
  daysUntilDue: number;
  /** Reorder score: 1.0 = exactly due, > 1 = overdue, < 1 = not yet. */
  score: number;
}

function score(thing: Thing, now: Date): Reorder | null {
  if (!thing.lastBought || !thing.intervalDays || thing.intervalDays <= 0) return null;
  const last = new Date(thing.lastBought + "T00:00:00").getTime();
  if (isNaN(last)) return null;
  const daysSince = Math.floor((now.getTime() - last) / DAY);
  const daysUntilDue = thing.intervalDays - daysSince;
  return { thing, daysSince, daysUntilDue, score: daysSince / thing.intervalDays };
}

/**
 * Classify each Thing relative to today:
 *  - staples → always relevant (~every shop).
 *  - due → reorder score ≥ 0.85 AND has at least 2 purchases.
 *  - soon → 0.5 ≤ score < 0.85 (next 1–2 weeks).
 *  - later → score < 0.5 (still got time).
 *  - occasional → too irregular to predict.
 */
export function classify(things: Thing[], now: Date = new Date()): {
  staples: Reorder[];
  due: Reorder[];
  soon: Reorder[];
  later: Reorder[];
  occasional: Thing[];
} {
  const staples: Reorder[] = [];
  const due: Reorder[] = [];
  const soon: Reorder[] = [];
  const later: Reorder[] = [];
  const occasional: Thing[] = [];

  for (const t of things) {
    if (t.behaviour === "occasional") {
      occasional.push(t);
      continue;
    }
    const r = score(t, now);
    if (!r) {
      occasional.push(t);
      continue;
    }
    if (t.behaviour === "staple") {
      staples.push(r);
    } else if (r.score >= 0.85 && t.timesBought >= 2) {
      due.push(r);
    } else if (r.score >= 0.5) {
      soon.push(r);
    } else {
      later.push(r);
    }
  }

  // Most-overdue / most-bought first.
  due.sort((a, b) => b.score - a.score);
  soon.sort((a, b) => b.score - a.score);
  later.sort((a, b) => b.score - a.score);
  staples.sort((a, b) => b.thing.timesBought - a.thing.timesBought);
  occasional.sort((a, b) => b.timesBought - a.timesBought);

  return { staples, due, soon, later, occasional };
}

export function formatDaysSince(d: number): string {
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 7) return `${d}d ago`;
  if (d < 30) return `${Math.round(d / 7)}w ago`;
  return `${Math.round(d / 30)}mo ago`;
}

export function formatInterval(d: number | null): string {
  if (!d) return "";
  if (d < 14) return `every ${d}d`;
  if (d < 60) return `every ${Math.round(d / 7)}w`;
  return `every ${Math.round(d / 30)}mo`;
}
