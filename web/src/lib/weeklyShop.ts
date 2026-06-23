import { buildShoppingList, loadThings } from "./api";
import { classify, combineThings, formatDaysSince, formatInterval } from "./cadence";
import { matchCatalogue } from "./catalogue";
import type { Ingredient, PlanDay, ShoppingItem, Thing } from "./types";

type DraftItem = Omit<ShoppingItem, "checked">;

const STOP = new Set([
  "the", "and", "with", "from", "sainsburys", "sainsbury", "taste", "difference", "organic",
  "british", "loose", "pack", "free", "range", "fresh", "whole", "size", "for", "your",
]);

function tokens(s: string): Set<string> {
  return new Set(
    s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
      .map((w) => w.replace(/s$/, "")) // crude singularise (onions→onion)
      .filter((w) => w.length > 2 && !STOP.has(w))
  );
}
function overlap(a: Set<string>, b: Set<string>): boolean {
  for (const t of a) if (b.has(t)) return true;
  return false;
}
const fmtIng = (i: { name: string; quantity?: string }) => (i.quantity ? `${i.quantity} ${i.name}` : i.name);

export interface WeeklyShopResult {
  items: DraftItem[];
  counts: { meal: number; due: number; staple: number };
  usedPlan: boolean;
  usedCadence: boolean;
}

/**
 * Assemble a proposed weekly order:
 *   meal-plan needs  +  due-to-reorder things  +  every-shop staples
 * deduped (a meal need that matches a staple/due 'thing' wins, so we don't list
 * "onions" twice), each item tagged with WHY it's there.
 */
export async function buildWeeklyShop(
  plan: PlanDay[],
  pantry: Ingredient[],
  manualThings: Thing[] = []
): Promise<WeeklyShopResult> {
  // 1. Meal needs (consolidated + pantry-excluded by the existing AI builder).
  let mealItems: DraftItem[] = [];
  if (plan.length > 0) {
    const recipes = plan.flatMap((d) => {
      const entries = [{ title: d.recipe.title, ingredients: d.recipe.ingredients.map(fmtIng) }];
      if (d.vegOption?.ingredients?.length) {
        entries.push({ title: `${d.vegOption.title} (veg option)`, ingredients: d.vegOption.ingredients.map(fmtIng) });
      }
      return entries;
    });
    const items = await buildShoppingList({ recipes, pantry: pantry.map((i) => i.name) });
    mealItems = items.map((i) => ({ ...i, source: "meal" as const }));
    // Resolve each recipe ingredient to a real Sainsbury's catalogue product so it
    // carries a sku (exact basket add) + a current price, when not already set.
    mealItems = await Promise.all(
      mealItems.map(async (it) => {
        if (it.sku) return it;
        const m = await matchCatalogue(it.name);
        return m?.sku ? { ...it, sku: m.sku } : it;
      })
    );
  }

  // 2. Cadence: due + staples from the clustered "things".
  const due: DraftItem[] = [];
  const staples: DraftItem[] = [];
  const seed = await loadThings();
  const allThings = combineThings(seed?.things ?? [], manualThings);
  if (allThings.length > 0) {
    const { due: dueR, staples: stapleR } = classify(allThings);
    const mealTokens = mealItems.map((m) => tokens(m.name));
    const pantryTokens = pantry.map((p) => tokens(p.name));
    const covered = (thing: Thing) => {
      const tk = tokens(thing.thing);
      return mealTokens.some((mt) => overlap(mt, tk)) || pantryTokens.some((pt) => overlap(pt, tk));
    };
    // Only surface a quantity when the usual amount is more than one (keeps single buys clean).
    const qtyOf = (t: Thing) => (t.typicalQty && t.typicalQty !== "1" ? t.typicalQty : undefined);
    for (const r of dueR) {
      if (!r.thing.preferred || covered(r.thing)) continue;
      due.push({
        name: r.thing.preferred.name,
        quantity: qtyOf(r.thing),
        category: r.thing.category,
        sku: r.thing.preferred.sku,
        recipes: [],
        source: "due",
        reason: `${formatInterval(r.thing.intervalDays)} · last ${formatDaysSince(r.daysSince)}`,
      });
    }
    for (const r of stapleR) {
      if (!r.thing.preferred || covered(r.thing)) continue;
      staples.push({
        name: r.thing.preferred.name,
        quantity: qtyOf(r.thing),
        category: r.thing.category,
        sku: r.thing.preferred.sku,
        recipes: [],
        source: "staple",
        reason: "every shop",
      });
    }
  }

  // 3. Combine (meal → due → staple), dedupe by product name.
  const seen = new Set<string>();
  const items: DraftItem[] = [];
  for (const it of [...mealItems, ...due, ...staples]) {
    const k = it.name.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    items.push(it);
  }

  return {
    items,
    counts: { meal: mealItems.length, due: due.length, staple: staples.length },
    usedPlan: plan.length > 0,
    usedCadence: allThings.length > 0,
  };
}
