import { useEffect, useMemo, useState } from "react";

import { loadFrequency, loadOffers, loadThings, type FreqData } from "../lib/api";
import { combineThings } from "../lib/cadence";
import { matchOffers, offerToListItem, type OfferMatch } from "../lib/offers";
import { factsFromThing } from "../lib/productFacts";
import { usePersistedState } from "../lib/usePersistedState";
import { useStore } from "../lib/store";
import type { OffersSeed, Thing } from "../lib/types";
import { CategoryFilter, categoryCounts } from "./CategoryFilter";
import { HoverInfo } from "./HoverInfo";

const offerCat = (m: OfferMatch) => m.thing?.category ?? m.offer.category ?? "Other";

function fmtDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00");
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

function OfferCard({ m, onAdd, onDismiss, added, freq }: {
  m: OfferMatch;
  onAdd: (m: OfferMatch) => void;
  onDismiss: (m: OfferMatch) => void;
  added: boolean;
  freq?: FreqData | null;
}) {
  const o = m.offer;
  return (
    <div className={`offerCard${m.due ? " due" : ""}`}>
      <div className="offerMain">
        <div className="offerName">
          {m.thing ? <HoverInfo {...factsFromThing(m.thing, freq)}>{o.name}</HoverInfo> : o.name}
          {o.size && !o.name.toLowerCase().includes(o.size.toLowerCase()) && <span className="qty">{o.size}</span>}
        </div>
        <div className="offerPrices">
          {o.offerPrice && <span className="offerNow">{o.offerPrice}</span>}
          {o.standardPrice && o.standardPrice !== o.offerPrice && <span className="offerWas">{o.standardPrice}</span>}
          {o.nectarPrice && o.nectarPrice === o.offerPrice && <span className="nectar">Nectar {o.nectarPrice}</span>}
          {m.saving?.pct ? <span className="offerSave">−{m.saving.pct}%</span> : null}
        </div>
        <div className="offerReason">{m.reason}</div>
      </div>
      <div className="offerActions">
        {added ? (
          <span className="itemTag">✓ on list</span>
        ) : (
          <button className="iconBtn" onClick={() => onAdd(m)}>+ List</button>
        )}
        <button className="linkBtn sm" onClick={() => onDismiss(m)} title="Not interested">✕</button>
      </div>
    </div>
  );
}

export function Offers() {
  const { manualThings, addListItems, shoppingList, dismissedOffers, dismissOffer, restoreOffers } = useStore();
  const [offers, setOffers] = useState<OffersSeed | null>(null);
  const [things, setThings] = useState<Thing[]>([]);
  const [freq, setFreq] = useState<FreqData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([loadOffers(), loadThings()]).then(([o, t]) => {
      if (!alive) return;
      setOffers(o);
      setThings(t?.things ?? []);
      setLoading(false);
    });
    void loadFrequency().then((f) => { if (alive) setFreq(f); });
    return () => { alive = false; };
  }, []);

  const [catFilter, setCatFilter] = usePersistedState<string | null>("pp_offers_cat", null);
  const dismissed = useMemo(() => new Set(dismissedOffers), [dismissedOffers]);
  const allThings = useMemo(() => combineThings(things, manualThings), [things, manualThings]);
  const allBuckets = useMemo(
    () => matchOffers(offers?.items ?? [], allThings, { dismissed }),
    [offers, allThings, dismissed]
  );
  const categories = useMemo(
    () => categoryCounts([...allBuckets.recommended, ...allBuckets.regular, ...allBuckets.category], offerCat),
    [allBuckets]
  );
  const buckets = useMemo(() => {
    if (!catFilter) return allBuckets;
    const f = (ms: OfferMatch[]) => ms.filter((m) => offerCat(m) === catFilter);
    return { recommended: f(allBuckets.recommended), regular: f(allBuckets.regular), category: f(allBuckets.category) };
  }, [allBuckets, catFilter]);

  const onList = useMemo(() => new Set(shoppingList.map((i) => i.name.toLowerCase())), [shoppingList]);
  const isAdded = (m: OfferMatch) => onList.has(m.offer.name.toLowerCase());

  const add = (m: OfferMatch) => {
    addListItems([offerToListItem(m)]);
    setNotice(`Added “${m.offer.name}” to your shopping list.`);
  };
  const addAll = (ms: OfferMatch[]) => {
    const fresh = ms.filter((m) => !isAdded(m));
    if (fresh.length === 0) return;
    addListItems(fresh.map(offerToListItem));
    setNotice(`Added ${fresh.length} offer${fresh.length > 1 ? "s" : ""} to your shopping list.`);
  };
  const dismiss = (m: OfferMatch) => dismissOffer(m.offer.sku || m.offer.name.toLowerCase());

  const total = buckets.recommended.length + buckets.regular.length + buckets.category.length;
  const recAddable = buckets.recommended.filter((m) => !isAdded(m)).length;

  const Section = ({ title, sub, items, accent }: { title: string; sub: string; items: OfferMatch[]; accent?: boolean }) => {
    if (items.length === 0) return null;
    const savings = items.reduce((s, m) => s + (m.saving?.amount ?? 0), 0);
    return (
      <div className="card stack">
        <div className="spread">
          <div>
            <h2 className="cardTitle">
              {title} ({items.length})
              {savings > 0.005 && <span className="savingsTag">save £{savings.toFixed(2)}</span>}
            </h2>
            <p className="muted" style={{ margin: "2px 0 0" }}>{sub}</p>
          </div>
          {accent && (
            <button className="btn primary" onClick={() => addAll(items)} disabled={items.every(isAdded)}>
              + Add all to list
            </button>
          )}
        </div>
        <div className="stack" style={{ gap: 8 }}>
          {items.map((m) => (
            <OfferCard key={m.offer.sku || m.offer.name} m={m} onAdd={add} onDismiss={dismiss} added={isAdded(m)} freq={freq} />
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="stack">
      <div className="card stack">
        <div className="spread">
          <div>
            <h2 className="cardTitle">🔖 On offer this week</h2>
            <p className="muted" style={{ margin: "2px 0 0" }}>
              {loading
                ? "Checking this week's offers…"
                : offers?.generatedAt
                ? `Offers collected ${fmtDate(offers.generatedAt)} — matched against what you usually buy.`
                : "Matched against what you usually buy."}
            </p>
          </div>
          {dismissedOffers.length > 0 && (
            <button className="btn sm" onClick={restoreOffers}>↺ Show {dismissedOffers.length} hidden</button>
          )}
        </div>
        {notice && <div className="banner">{notice}</div>}
        {!loading && total === 0 && (
          <p className="muted">
            {(offers?.items.length ?? 0) === 0
              ? "No offers loaded yet. Each Monday's offers spreadsheet gets pulled in here automatically and matched to your usuals."
              : "None of this week's offers match what you usually buy. Nothing to stock up on."}
          </p>
        )}
        {!loading && recAddable > 0 && (
          <div className="banner">
            {recAddable} offer{recAddable > 1 ? "s" : ""} you're due for or stock up on {recAddable > 1 ? "are" : "is"} on
            offer — add them in one tap below.
          </div>
        )}
        {categories.length > 1 && (
          <div className="filterRow">
            <CategoryFilter categories={categories} value={catFilter} onChange={setCatFilter} />
          </div>
        )}
      </div>

      <Section
        title="Recommended"
        sub="On offer AND you're due to reorder (or you stock up on these). Worth grabbing now."
        items={buckets.recommended}
        accent
      />
      <Section
        title="You buy these"
        sub="On offer and on your usual list — your call whether to stock up."
        items={buckets.regular}
        accent
      />
      <Section
        title="In categories you stock up in"
        sub="Not something you've bought before, but in a category you tend to buy on offer."
        items={buckets.category}
      />
    </div>
  );
}
