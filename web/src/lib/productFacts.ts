import type { FreqData } from "./api";
import type { Facts } from "../components/HoverInfo";
import { formatDaysSince } from "./cadence";
import { findMyProduct, type ProductMatch } from "./productMatch";
import type { Thing, ThingVariant, Usual } from "./types";

const DAY = 86_400_000;

function daysSince(iso?: string, now = new Date()): number | null {
  if (!iso) return null;
  const t = new Date(iso + "T00:00:00").getTime();
  if (isNaN(t)) return null;
  return Math.floor((now.getTime() - t) / DAY);
}

function dateShort(iso?: string, now = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00");
  if (isNaN(d.getTime())) return "";
  const opts: Intl.DateTimeFormatOptions =
    d.getFullYear() === now.getFullYear()
      ? { day: "numeric", month: "short" }
      : { day: "numeric", month: "short", year: "numeric" };
  return d.toLocaleDateString("en-GB", opts);
}

/** Readable cadence for a tooltip ("every 2 weeks") — fuller than the inline "every 2w". */
function cadenceLong(d?: number | null): string | null {
  if (!d || d <= 0) return null;
  if (d < 14) return `about every ${d} days`;
  if (d < 60) return `about every ${Math.round(d / 7)} weeks`;
  return `about every ${Math.round(d / 30)} months`;
}

/** Three-letter month labels for a sparkline of monthly counts (from FreqData). */
function sparkFrom(freq: FreqData | null | undefined, id?: string): Facts["spark"] {
  if (!freq || !id) return undefined;
  const counts = freq.things[id];
  if (!counts || counts.length < 2 || counts.every((n) => n === 0)) return undefined;
  const labels = freq.months.map((m) => {
    const d = new Date(m + "-01T00:00:00");
    return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { month: "short" });
  });
  return { counts, labels };
}

interface Core {
  name?: string;
  lastBought?: string;
  intervalDays?: number | null;
  timesBought?: number;
  typicalQty?: string;
  lastPrice?: string;
  currentPrice?: string;
  nectarPrice?: string;
  fromHistory?: boolean;
  spark?: Facts["spark"];
  note?: string;
}

function build(c: Core): Facts {
  const rows: Facts["rows"] = [];
  const ds = daysSince(c.lastBought);
  if (c.lastBought) {
    const when = dateShort(c.lastBought);
    rows.push({
      label: "Last ordered",
      value: ds != null ? `${formatDaysSince(ds)} · ${when}` : when,
      accent: true,
    });
  }
  const cadence = cadenceLong(c.intervalDays);
  if (cadence) rows.push({ label: "You reorder", value: cadence });
  if (c.timesBought && c.timesBought > 0) {
    rows.push({ label: "Bought before", value: `${c.timesBought} time${c.timesBought === 1 ? "" : "s"}` });
  }
  if (c.typicalQty && c.typicalQty !== "1") rows.push({ label: "Usual amount", value: `${c.typicalQty} per shop` });
  const now = c.currentPrice ? (c.nectarPrice ? `${c.currentPrice} · Nectar ${c.nectarPrice}` : c.currentPrice) : undefined;
  if (now) rows.push({ label: "Price now", value: now });
  else if (c.lastPrice) rows.push({ label: "Last paid", value: c.lastPrice });

  const cycle =
    c.intervalDays && c.intervalDays > 0 && ds != null && ds >= 0
      ? { pct: ds / c.intervalDays, daysSince: ds, intervalDays: c.intervalDays, overdue: ds >= c.intervalDays }
      : undefined;

  const note = c.note ?? (c.fromHistory ? "From your order history" : undefined);
  return { title: c.name, rows, cycle, spark: c.spark, note };
}

/** Hover facts straight from a clustered Thing (Usuals / Offers already hold one). */
export function factsFromThing(t: Thing, freq?: FreqData | null): Facts {
  return build({
    name: t.preferred?.name ?? t.thing,
    lastBought: t.lastBought,
    intervalDays: t.intervalDays,
    timesBought: t.timesBought,
    typicalQty: t.typicalQty,
    lastPrice: t.preferred?.lastPrice,
    currentPrice: t.preferred?.currentPrice,
    nectarPrice: t.preferred?.nectarPrice,
    spark: sparkFrom(freq, t.id),
    note: "Built from your uploaded receipts",
  });
}

/** Hover facts for ONE specific product variant under a thing (the rows in Usuals). */
export function factsFromVariant(v: ThingVariant): Facts {
  const rows: Facts["rows"] = [];
  const ds = daysSince(v.lastBought);
  if (v.lastBought) rows.push({ label: "Last ordered", value: ds != null ? `${formatDaysSince(ds)} · ${dateShort(v.lastBought)}` : dateShort(v.lastBought), accent: true });
  if (v.firstBought && v.firstBought !== v.lastBought) rows.push({ label: "First ordered", value: dateShort(v.firstBought) });
  rows.push({ label: "Times bought", value: `${v.timesBought} time${v.timesBought === 1 ? "" : "s"}` });
  if (v.size) rows.push({ label: "Size", value: v.size });
  if (v.lastPrice) rows.push({ label: "Last paid", value: v.lastPrice });
  const now = v.currentPrice ? (v.nectarPrice ? `${v.currentPrice} · Nectar ${v.nectarPrice}` : v.currentPrice) : undefined;
  if (now && now !== v.lastPrice) rows.push({ label: "Price now", value: now });
  return { title: v.name, rows, note: "Each “×” is one receipt with this exact product; “£” is what you last paid." };
}

function factsFromMatch(m: ProductMatch, freq?: FreqData | null): Facts {
  if (!m.found) return { rows: [] };
  return build({
    name: m.product?.name ?? m.thing,
    lastBought: m.lastBought,
    intervalDays: m.intervalDays,
    timesBought: m.timesBought,
    typicalQty: m.typicalQty,
    lastPrice: m.product?.lastPrice,
    currentPrice: m.currentPrice,
    nectarPrice: m.nectarPrice,
    fromHistory: m.source === "history",
    spark: sparkFrom(freq, m.id),
  });
}

/** Resolve a free-text product/line name → hover facts via the household's history. */
export function factsForName(name: string, things: Thing[], usuals: Usual[], freq?: FreqData | null): Facts {
  return factsFromMatch(findMyProduct(name, things, usuals), freq);
}
