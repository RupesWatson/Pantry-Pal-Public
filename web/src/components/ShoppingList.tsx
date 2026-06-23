import { useEffect, useMemo, useState } from "react";

import { addToBasket, getUsuals, loadFrequency, loadThings, type FreqData } from "../lib/api";
import { parsePrice, priceFor } from "../lib/catalogue";
import { combineThings } from "../lib/cadence";
import { factsForName } from "../lib/productFacts";
import { buildWeeklyShop } from "../lib/weeklyShop";
import { usePersistedState } from "../lib/usePersistedState";
import { useStore } from "../lib/store";
import type { ShoppingItem, ShoppingSource, Thing, Usual } from "../lib/types";
import { CategoryFilter, categoryCounts } from "./CategoryFilter";
import { HoverInfo } from "./HoverInfo";

const SOURCE_META: Record<ShoppingSource, { label: string; icon: string }> = {
  meal: { label: "For your meals", icon: "🍽" },
  due: { label: "Due to reorder", icon: "🔁" },
  staple: { label: "Every-shop staples", icon: "🛒" },
  offer: { label: "On offer", icon: "🔖" },
  manual: { label: "Added by you", icon: "✏️" },
};
const SOURCE_ORDER: ShoppingSource[] = ["meal", "due", "staple", "offer", "manual"];

export function ShoppingList() {
  const { plan, pantry, shoppingList, setShoppingList, toggleItem, workingBasket, recordBasketResults, manualThings } = useStore();
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [catFilter, setCatFilter] = usePersistedState<string | null>("pp_list_cat", null);

  const addedNames = useMemo(
    () => new Set(workingBasket.filter((i) => i.status === "added").map((i) => i.name.toLowerCase())),
    [workingBasket]
  );

  // Load cadence data so each line can show its order history on hover.
  const [things, setThings] = useState<Thing[]>([]);
  const [usuals, setUsuals] = useState<Usual[]>([]);
  const [freq, setFreq] = useState<FreqData | null>(null);
  useEffect(() => {
    let alive = true;
    void loadThings().then((t) => { if (alive && t?.things) setThings(t.things); });
    void getUsuals().then((u) => { if (alive) setUsuals(u.usuals); });
    void loadFrequency().then((f) => { if (alive) setFreq(f); });
    return () => { alive = false; };
  }, []);
  const allThings = useMemo(() => combineThings(things, manualThings), [things, manualThings]);
  const factsOf = useMemo(() => {
    const cache = new Map<string, ReturnType<typeof factsForName>>();
    return (name: string) => {
      let f = cache.get(name);
      if (!f) { f = factsForName(name, allThings, usuals, freq); cache.set(name, f); }
      return f;
    };
  }, [allThings, usuals, freq]);

  // Resolve each item's price from the Sainsbury's catalogue (by sku, else name).
  type ItemPrice = { price: number | null; nectar: number | null; priceStr?: string; nectarStr?: string };
  const [prices, setPrices] = useState<Map<string, ItemPrice>>(new Map());
  useEffect(() => {
    let alive = true;
    (async () => {
      const map = new Map<string, ItemPrice>();
      for (const item of shoppingList) {
        if (map.has(item.name)) continue;
        const p = await priceFor(item.sku, item.name);
        if (p?.price) map.set(item.name, { price: parsePrice(p.price), nectar: parsePrice(p.nectarPrice), priceStr: p.price, nectarStr: p.nectarPrice });
      }
      if (alive) setPrices(map);
    })();
    return () => { alive = false; };
  }, [shoppingList]);

  const lineCount = (q?: string) => { const m = /^\s*(\d+)\s*$/.exec(q ?? ""); return m ? Math.min(12, Math.max(1, parseInt(m[1]!, 10))) : 1; };
  const fmt = (n: number) => `£${n.toFixed(2)}`;

  // Total for the currently-visible items (respects the category filter).
  const totals = useMemo(() => {
    const items = catFilter ? shoppingList.filter((i) => i.category === catFilter) : shoppingList;
    let std = 0, nectar = 0, priced = 0, unpriced = 0;
    for (const it of items) {
      const p = prices.get(it.name);
      const c = lineCount(it.quantity);
      if (p?.price != null) { std += p.price * c; nectar += (p.nectar ?? p.price) * c; priced++; }
      else unpriced++;
    }
    return { std, nectar, priced, unpriced, save: std - nectar };
  }, [shoppingList, prices, catFilter]);

  const build = async () => {
    setBuilding(true);
    setError(null);
    setNotice(null);
    try {
      const res = await buildWeeklyShop(plan, pantry, manualThings);
      setShoppingList(res.items);
      const bits: string[] = [];
      if (res.counts.meal) bits.push(`${res.counts.meal} for meals`);
      if (res.counts.due) bits.push(`${res.counts.due} due to reorder`);
      if (res.counts.staple) bits.push(`${res.counts.staple} staples`);
      setNotice(
        res.items.length === 0
          ? "Nothing to add yet — plan some meals (Plan tab) or add receipts so I know what's due."
          : `Built your shop: ${bits.join(" · ")}.${!res.usedPlan ? " (No meal plan yet — that's just your reorders.)" : ""}`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't build your shop");
    } finally {
      setBuilding(false);
    }
  };

  const addOne = async (item: ShoppingItem) => {
    setNotice(null);
    setAdding((s) => new Set(s).add(item.name));
    try {
      const res = await addToBasket([{ name: item.name, category: item.category, url: item.sku, quantity: item.quantity }]);
      if (res.ok) recordBasketResults(res.results);
      else if ("needsTwoFactor" in res) setNotice(res.message);
      else setNotice(res.error);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Couldn't add that item.");
    } finally {
      setAdding((s) => {
        const n = new Set(s);
        n.delete(item.name);
        return n;
      });
    }
  };

  const addAll = async () => {
    const pending = shoppingList.filter((i) => !i.checked && !addedNames.has(i.name.toLowerCase()));
    if (pending.length === 0) return;
    setNotice(null);
    setBulk(true);
    try {
      const res = await addToBasket(pending.map((i) => ({ name: i.name, category: i.category, url: i.sku, quantity: i.quantity })));
      if (res.ok) {
        recordBasketResults(res.results);
        setNotice(`Added ${res.summary.matched} of ${res.summary.total} items to your basket.`);
      } else if ("needsTwoFactor" in res) setNotice(res.message);
      else setNotice(res.error);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Couldn't add the items.");
    } finally {
      setBulk(false);
    }
  };

  const categories = useMemo(() => categoryCounts(shoppingList, (i) => i.category), [shoppingList]);

  // Group by source (why it's on the list) — the insightful view, filtered by category.
  const grouped = useMemo(() => {
    const acc: Record<ShoppingSource, ShoppingItem[]> = { meal: [], due: [], staple: [], offer: [], manual: [] };
    for (const item of shoppingList) {
      if (catFilter && item.category !== catFilter) continue;
      acc[item.source ?? "manual"].push(item);
    }
    return acc;
  }, [shoppingList, catFilter]);

  const pending = shoppingList.filter((i) => !i.checked && !addedNames.has(i.name.toLowerCase()));
  const pendingCount = pending.length;
  const pendingTotal = pending.reduce((s, it) => { const p = prices.get(it.name); return p?.price != null ? s + p.price * lineCount(it.quantity) : s; }, 0);

  const renderItem = (item: ShoppingItem) => {
    const isAdded = addedNames.has(item.name.toLowerCase());
    const isAdding = adding.has(item.name);
    return (
      <div className={`listItem${isAdded ? " added" : ""}`} key={item.name}>
        <button
          className={`checkbox${item.checked ? " on" : ""}`}
          onClick={() => toggleItem(item.name)}
          aria-label={item.checked ? `Untick ${item.name}` : `Tick ${item.name}`}
        >
          {item.checked ? "✓" : ""}
        </button>
        <div className="itemName" style={{ display: "flex", flexDirection: "column", gap: 1, flex: 1, minWidth: 0 }}>
          <span className={item.checked ? "done" : ""}>
            <HoverInfo {...factsOf(item.name)}>{item.name}</HoverInfo>
            {item.quantity && <span className="qty">{item.quantity}</span>}
          </span>
          {item.reason && <small className="reason">{item.reason}</small>}
        </div>
        {(() => {
          const p = prices.get(item.name);
          const c = lineCount(item.quantity);
          if (p?.price == null) return null;
          return (
            <span className="itemPrice">
              {fmt(p.price * c)}
              {p.nectar != null && p.nectar < p.price && <small className="priceNectar">Nectar {fmt(p.nectar * c)}</small>}
            </span>
          );
        })()}
        {isAdded ? (
          <span className="itemTag">✓ in basket</span>
        ) : (
          <button className="iconBtn" onClick={() => addOne(item)} disabled={isAdding || item.checked}>
            {isAdding ? "Adding…" : "+ Basket"}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="stack">
      <div className="card stack">
        <div className="spread">
          <div>
            <h2 className="cardTitle">This week's shop</h2>
            <p className="muted" style={{ margin: "2px 0 0" }}>Your meals + what's due to reorder + staples, in one list.</p>
          </div>
          <button className="btn primary" onClick={build} disabled={building}>
            {building ? "Building…" : shoppingList.length > 0 ? "↻ Rebuild" : "✨ Build this week's shop"}
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        {notice && <div className="banner">{notice}</div>}
        {shoppingList.length > 0 && categories.length > 1 && (
          <div className="filterRow">
            <CategoryFilter categories={categories} value={catFilter} onChange={setCatFilter} />
          </div>
        )}

        {shoppingList.length === 0 ? (
          <p className="muted">
            Tap <strong>Build this week's shop</strong> to combine your meal plan with what's due to reorder.
          </p>
        ) : SOURCE_ORDER.every((s) => grouped[s].length === 0) ? (
          <p className="muted">No items in this category.</p>
        ) : (
          SOURCE_ORDER.filter((s) => grouped[s].length > 0).map((s) => (
            <div key={s}>
              <div className="catTitle">{SOURCE_META[s].icon} {SOURCE_META[s].label} ({grouped[s].length})</div>
              {grouped[s].map(renderItem)}
            </div>
          ))
        )}

        {shoppingList.length > 0 && totals.priced > 0 && (
          <div className="totalBar">
            <span className="totalLabel">Estimated total{catFilter ? ` · ${catFilter}` : ""}</span>
            <span className="totalValue">
              {fmt(totals.std)}
              {totals.save > 0.005 && (
                <small className="totalNectar">{fmt(totals.nectar)} with Nectar · save {fmt(totals.save)}</small>
              )}
              {totals.unpriced > 0 && <small className="muted" style={{ marginLeft: 8 }}>+{totals.unpriced} not priced</small>}
            </span>
          </div>
        )}
      </div>

      {shoppingList.length > 0 && (
        <div className="card stack">
          <button className="btn primary block lg" onClick={addAll} disabled={bulk || pendingCount === 0}>
            {bulk ? "Adding to basket…" : `🛒 Add all to basket (${pendingCount}${pendingTotal > 0 ? ` · ${fmt(pendingTotal)}` : ""})`}
          </button>
          <div className="banner warn">
            <span>⚠️</span>
            <span>
              Adding logs into your Sainsbury's account and puts items in your basket — then stops so you
              review and check out. It automates a logged-in session, which may breach Sainsbury's terms;
              you accept that risk.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
