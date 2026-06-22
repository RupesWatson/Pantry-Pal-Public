import { useMemo, useState } from "react";

import { addToBasket } from "../lib/api";
import { buildWeeklyShop } from "../lib/weeklyShop";
import { useStore } from "../lib/store";
import type { ShoppingItem, ShoppingSource } from "../lib/types";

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

  const addedNames = useMemo(
    () => new Set(workingBasket.filter((i) => i.status === "added").map((i) => i.name.toLowerCase())),
    [workingBasket]
  );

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

  // Group by source (why it's on the list) — the insightful view.
  const grouped = useMemo(() => {
    const acc: Record<ShoppingSource, ShoppingItem[]> = { meal: [], due: [], staple: [], offer: [], manual: [] };
    for (const item of shoppingList) acc[item.source ?? "manual"].push(item);
    return acc;
  }, [shoppingList]);

  const pendingCount = shoppingList.filter((i) => !i.checked && !addedNames.has(i.name.toLowerCase())).length;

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
        <div className="itemName" style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <span className={item.checked ? "done" : ""}>
            {item.name}
            {item.quantity && <span className="qty">{item.quantity}</span>}
          </span>
          {item.reason && <small className="reason">{item.reason}</small>}
        </div>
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

        {shoppingList.length === 0 ? (
          <p className="muted">
            Tap <strong>Build this week's shop</strong> to combine your meal plan with what's due to reorder.
          </p>
        ) : (
          SOURCE_ORDER.filter((s) => grouped[s].length > 0).map((s) => (
            <div key={s}>
              <div className="catTitle">{SOURCE_META[s].icon} {SOURCE_META[s].label} ({grouped[s].length})</div>
              {grouped[s].map(renderItem)}
            </div>
          ))
        )}
      </div>

      {shoppingList.length > 0 && (
        <div className="card stack">
          <button className="btn primary block lg" onClick={addAll} disabled={bulk || pendingCount === 0}>
            {bulk ? "Adding to basket…" : `🛒 Add all to basket (${pendingCount})`}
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
