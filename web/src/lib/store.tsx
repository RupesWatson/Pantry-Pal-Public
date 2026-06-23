import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

import type {
  BasketItemResult, Ingredient, ManualThingSpec, PlanDay, ShoppingItem, ShoppingSource, Thing, WorkingBasketItem,
} from "./types";

const KEYS = {
  pantry: "pp_pantry",
  plan: "pp_plan",
  brief: "pp_brief",
  list: "pp_shopping_list",
  basket: "pp_working_basket",
  household: "pp_household",
  usualsCache: "pp_usuals_cache",
  manualThings: "pp_manual_things",
  dismissedOffers: "pp_dismissed_offers",
} as const;

function specToThing(spec: ManualThingSpec): Thing {
  const id = "manual-" + spec.thing.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const today = new Date().toISOString().slice(0, 10);
  const interval = spec.intervalDays ?? null;
  return {
    id,
    thing: spec.thing.trim(),
    category: spec.category || "Other",
    behaviour: interval != null && interval <= 10 ? "staple" : "periodic",
    timesBought: 1,
    intervalDays: interval,
    confidence: 0.5,
    firstBought: spec.lastBought || today,
    lastBought: spec.lastBought || today,
    preferred: spec.product ? { name: spec.product } : null,
    variants: spec.product ? [{ name: spec.product, timesBought: 1 }] : [],
    manual: true,
  };
}

export const DEFAULT_HOUSEHOLD =
  "Cooking dinner for a household of three.\n" +
  "- The two meat-eaters share the same main each night. Both prefer chicken (and chicken breast when there's a choice). One of them doesn't eat fish except breaded fish (e.g. fish fingers / breaded fillets), so the shared main should be meat — usually chicken — and never plain (un-breaded) fish; breaded fish is fine occasionally.\n" +
  "- The third person is pescatarian (vegetarian but also eats fish), so their option alongside can be vegetarian or fish.\n" +
  "- The freezer usually holds large packets of chicken tenders — good for a quick main and already in stock, so no need to shop for them.";

// Earlier default(s); a saved value equal to one of these is migrated to the new
// DEFAULT_HOUSEHOLD (so unedited households update; custom edits are preserved).
const OLD_DEFAULT_HOUSEHOLDS = [
  "Cooking for a household of three — two eat meat, one is vegetarian. Each weeknight there is one meat- or fish-based main for the meat-eaters, plus a simple vegetarian salad or low-effort dish for the vegetarian.",
];

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota / private mode — ignore */
  }
}

type Store = {
  pantry: Ingredient[];
  setPantry: (i: Ingredient[]) => void;

  plan: PlanDay[];
  setPlan: (p: PlanDay[]) => void;

  brief: string;
  setBrief: (b: string) => void;

  household: string;
  setHousehold: (h: string) => void;

  usualsCache: string[];
  setUsualsCache: (names: string[]) => void;

  manualThings: Thing[];
  rememberThing: (spec: ManualThingSpec) => Thing;
  removeManualThing: (id: string) => void;

  shoppingList: ShoppingItem[];
  setShoppingList: (items: Omit<ShoppingItem, "checked">[]) => void;
  addListItems: (items: { name: string; category?: string; quantity?: string; sku?: string; source?: ShoppingSource }[]) => void;
  removeListItems: (names: string[]) => void;
  toggleItem: (name: string) => void;

  workingBasket: WorkingBasketItem[];
  recordBasketResults: (results: BasketItemResult[]) => void;
  clearWorkingBasket: () => void;

  compare: string[]; // recipe ids selected for comparison
  toggleCompare: (id: string) => void;
  clearCompare: () => void;

  dismissedOffers: string[]; // offer keys (sku or name) the user has hidden
  dismissOffer: (key: string) => void;
  restoreOffers: () => void;

  reset: () => void;
};

const StoreContext = createContext<Store | undefined>(undefined);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [pantry, setPantryState] = useState<Ingredient[]>(() => load(KEYS.pantry, []));
  const [plan, setPlanState] = useState<PlanDay[]>(() => load(KEYS.plan, []));
  const [brief, setBriefState] = useState<string>(() => load(KEYS.brief, ""));
  const [household, setHouseholdState] = useState<string>(() => {
    const saved = load<string>(KEYS.household, "");
    return !saved || OLD_DEFAULT_HOUSEHOLDS.includes(saved.trim()) ? DEFAULT_HOUSEHOLD : saved;
  });
  const [usualsCache, setUsualsCacheState] = useState<string[]>(() => load(KEYS.usualsCache, []));
  const [manualThings, setManualThings] = useState<Thing[]>(() => load(KEYS.manualThings, []));
  const [shoppingList, setListState] = useState<ShoppingItem[]>(() => load(KEYS.list, []));
  const [workingBasket, setBasketState] = useState<WorkingBasketItem[]>(() => load(KEYS.basket, []));
  const [compare, setCompare] = useState<string[]>([]);
  const [dismissedOffers, setDismissedOffers] = useState<string[]>(() => load(KEYS.dismissedOffers, []));

  useEffect(() => save(KEYS.pantry, pantry), [pantry]);
  useEffect(() => save(KEYS.plan, plan), [plan]);
  useEffect(() => save(KEYS.brief, brief), [brief]);
  useEffect(() => save(KEYS.household, household), [household]);
  useEffect(() => save(KEYS.usualsCache, usualsCache), [usualsCache]);
  useEffect(() => save(KEYS.manualThings, manualThings), [manualThings]);
  useEffect(() => save(KEYS.list, shoppingList), [shoppingList]);
  useEffect(() => save(KEYS.basket, workingBasket), [workingBasket]);
  useEffect(() => save(KEYS.dismissedOffers, dismissedOffers), [dismissedOffers]);

  const value = useMemo<Store>(
    () => ({
      pantry,
      setPantry: setPantryState,
      plan,
      setPlan: setPlanState,
      brief,
      setBrief: setBriefState,
      household,
      setHousehold: setHouseholdState,
      usualsCache,
      setUsualsCache: setUsualsCacheState,

      manualThings,
      rememberThing: (spec) => {
        const t = specToThing(spec);
        setManualThings((prev) => [...prev.filter((x) => x.id !== t.id), t]);
        return t;
      },
      removeManualThing: (id) => setManualThings((prev) => prev.filter((x) => x.id !== id)),

      shoppingList,
      setShoppingList: (items) => setListState(items.map((i) => ({ ...i, checked: false }))),
      addListItems: (items) =>
        setListState((prev) => {
          const seen = new Set(prev.map((i) => i.name.toLowerCase()));
          const next = [...prev];
          for (const it of items) {
            if (it.name && !seen.has(it.name.toLowerCase())) {
              seen.add(it.name.toLowerCase());
              next.push({ name: it.name, category: it.category ?? "Other", quantity: it.quantity, sku: it.sku, recipes: [], checked: false, source: it.source ?? "manual" });
            }
          }
          return next;
        }),
      removeListItems: (names) => {
        const lower = new Set(names.map((n) => n.toLowerCase()));
        setListState((prev) => prev.filter((i) => !lower.has(i.name.toLowerCase())));
      },
      toggleItem: (name) =>
        setListState((prev) => prev.map((i) => (i.name === name ? { ...i, checked: !i.checked } : i))),

      workingBasket,
      recordBasketResults: (results) =>
        setBasketState((prev) => {
          const byName = new Map(prev.map((i) => [i.name.toLowerCase(), i]));
          for (const r of results) {
            byName.set(r.item.toLowerCase(), {
              name: r.item,
              matchedTitle: r.matchedTitle,
              url: r.sainsburysProductUrl,
              status: r.matched ? "added" : "failed",
              error: r.error,
            });
          }
          return [...byName.values()];
        }),
      clearWorkingBasket: () => setBasketState([]),

      compare,
      toggleCompare: (id) =>
        setCompare((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-3))),
      clearCompare: () => setCompare([]),

      dismissedOffers,
      dismissOffer: (key) =>
        setDismissedOffers((prev) => (prev.includes(key) ? prev : [...prev, key])),
      restoreOffers: () => setDismissedOffers([]),

      reset: () => {
        setPantryState([]);
        setPlanState([]);
        setBriefState("");
        setListState([]);
        setBasketState([]);
        setCompare([]);
      },
    }),
    [pantry, plan, brief, household, usualsCache, manualThings, shoppingList, workingBasket, compare, dismissedOffers]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used within StoreProvider");
  return ctx;
}
