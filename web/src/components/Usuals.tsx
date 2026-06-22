import { useEffect, useMemo, useRef, useState } from "react";

import {
  fileToDataUrl,
  fileToDownscaledDataUrl,
  getUsuals,
  loadThings,
  parseReceipt,
  saveToOrders,
} from "../lib/api";
import { classify, combineThings, formatDaysSince, formatInterval, type Reorder } from "../lib/cadence";
import { useStore } from "../lib/store";
import type { ParsedReceiptItem, Thing, ThingsSeed } from "../lib/types";

type Tab = "week" | "history";

function ThingRow({
  thing, reorder, onAddToList, expanded, onToggle, onRemoveManual,
}: {
  thing: Thing;
  reorder?: Reorder;
  onAddToList: (name: string, category: string, quantity?: string, sku?: string) => void;
  expanded: boolean;
  onToggle: () => void;
  onRemoveManual?: (id: string) => void;
}) {
  const qty = thing.typicalQty && thing.typicalQty !== "1" ? thing.typicalQty : undefined;
  const last = reorder ? formatDaysSince(reorder.daysSince) : null;
  const interval = formatInterval(thing.intervalDays);
  const overdue = reorder ? reorder.score >= 1 : false;
  const pref = thing.preferred;

  return (
    <div className={`thingRow${overdue ? " overdue" : ""}`}>
      <div className="thingMain">
        <button className="thingTitle" onClick={onToggle} aria-label={`Show variants for ${thing.thing}`}>
          <span className="caret">{expanded ? "▾" : "▸"}</span>
          <span className="thingName">{thing.thing}</span>
          {thing.manual && <span className="manualBadge">you added</span>}
          <span className="variantCount">{thing.variants.length > 1 ? `(${thing.variants.length})` : ""}</span>
        </button>
        <div className="thingMeta">
          {last && <span>last: {last}</span>}
          {interval && <span>· {interval}</span>}
          {pref?.currentPrice ? (
            <span>· {pref.currentPrice}{pref.nectarPrice && <span className="nectar">Nectar {pref.nectarPrice}</span>}</span>
          ) : pref?.lastPrice ? (
            <span>· {pref.lastPrice}</span>
          ) : null}
          {overdue && <span className="overdueBadge">DUE</span>}
        </div>
      </div>
      {thing.manual && onRemoveManual ? (
        <button className="iconBtn" onClick={() => onRemoveManual(thing.id)} aria-label={`Forget ${thing.thing}`} title="Forget this">×</button>
      ) : (
        <button
          className="iconBtn"
          onClick={() => pref && onAddToList(pref.name, thing.category, qty, pref.sku)}
          disabled={!pref}
          title={pref ? `Add ${qty ? qty + "× " : ""}${pref.name}` : "No product"}
        >
          + List{qty ? ` (${qty})` : ""}
        </button>
      )}
      {expanded && (
        <div className="variants">
          {thing.variants.map((v) => (
            <div key={v.name} className="variantRow">
              <span className="variantName">{v.name}</span>
              <span className="variantMeta">
                ×{v.timesBought}{v.lastPrice ? ` · ${v.lastPrice}` : ""}
              </span>
              <button className="iconBtn sm" onClick={() => onAddToList(v.name, thing.category, qty, v.sku)}>+ List</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function formatAgo(ts: number): string {
  const mins = Math.round((Date.now() - ts) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export function Usuals() {
  const { addListItems, setUsualsCache, manualThings, removeManualThing } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);

  // Receipt upload state (same as before)
  const [files, setFiles] = useState<{ name: string; dataUrl: string }[]>([]);
  const [parsing, setParsing] = useState(false);
  const [parsed, setParsed] = useState<ParsedReceiptItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // The two data sources
  const [things, setThings] = useState<ThingsSeed | null>(null);
  const [source, setSource] = useState<"live" | "cache" | "seed" | "empty">("empty");
  const [cachedAt, setCachedAt] = useState<number | undefined>(undefined);

  // UI state
  const [tab, setTab] = useState<Tab>("week");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showAllLater, setShowAllLater] = useState(false);
  const [showOccasional, setShowOccasional] = useState(false);

  // Load things (the cadence-aware seed) + sync usuals cache for the planner
  useEffect(() => {
    let alive = true;
    (async () => {
      const t = await loadThings();
      if (!alive) return;
      setThings(t);
    })();
    (async () => {
      try {
        const { source: s, cachedAt: ts, usuals } = await getUsuals();
        if (!alive) return;
        setSource(s);
        setCachedAt(ts);
        if (usuals.length > 0) setUsualsCache(usuals.map((u) => u.name));
      } catch { /* tolerated — things still load from CDN */ }
    })();
    return () => { alive = false; };
  }, [setUsualsCache]);

  const offline = source !== "live";

  const allThings = useMemo(() => combineThings(things?.things ?? [], manualThings), [things, manualThings]);

  const buckets = useMemo(() => {
    if (allThings.length === 0) return { staples: [], due: [], soon: [], later: [], occasional: [] as Thing[] };
    return classify(allThings);
  }, [allThings]);

  const onAddToList = (name: string, category: string, quantity?: string, sku?: string) => {
    addListItems([{ name, category, quantity, sku }]);
    setNotice(`Added ${quantity ? quantity + "× " : ""}“${name}” to your shopping list.`);
  };

  const toggle = (id: string) => {
    setExpanded((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  };

  // ── Receipts ────────────────────────────────────────────────────────────────
  const addFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setError(null);
    try {
      const picked = Array.from(list).slice(0, 6 - files.length);
      const out = await Promise.all(
        picked.map(async (f) => ({
          name: f.name,
          dataUrl: f.type === "application/pdf" ? await fileToDataUrl(f) : await fileToDownscaledDataUrl(f, 1600, 0.8),
        }))
      );
      setFiles((p) => [...p, ...out].slice(0, 6));
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't read those files"); }
  };
  const readReceipts = async () => {
    if (files.length === 0) return;
    setParsing(true); setError(null);
    try { setParsed(await parseReceipt(files.map((f) => f.dataUrl))); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't read the receipt"); }
    finally { setParsing(false); }
  };
  const save = async () => {
    if (!parsed || parsed.length === 0) return;
    setParsing(true); setError(null);
    try {
      await saveToOrders(parsed);
      setNotice(`Saved ${parsed.length} items to your usuals.`);
      setParsed(null); setFiles([]);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save — is the main PC on?"); }
    finally { setParsing(false); }
  };

  // ── History tab: search + grouped by category ───────────────────────────────
  const historyFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allThings
      .filter((t) => !q || t.thing.toLowerCase().includes(q) || t.variants.some((v) => v.name.toLowerCase().includes(q)))
      .sort((a, b) => b.timesBought - a.timesBought);
  }, [allThings, search]);

  const historyByCategory = useMemo(() => {
    return historyFiltered.reduce<Record<string, Thing[]>>((acc, t) => {
      (acc[t.category] ??= []).push(t);
      return acc;
    }, {});
  }, [historyFiltered]);

  const sourceLabel =
    source === "live" ? "● Live from your PC"
    : source === "cache" ? `◐ Saved on this device${cachedAt ? ` · synced ${formatAgo(cachedAt)}` : ""}`
    : source === "seed" ? "◌ Baseline (PC is off)"
    : "";

  return (
    <div className="stack">
      {/* ── Upload a receipt (collapsed under the header) ─────────────────────── */}
      <details className="card">
        <summary className="row" style={{ cursor: "pointer", listStyle: "none" }}>
          <strong>🧾 Add a receipt</strong>
          <span className="muted" style={{ marginLeft: 8, fontSize: 13 }}>Updates your usuals when the main PC is on</span>
        </summary>
        <div className="stack" style={{ marginTop: 12 }}>
          <div className="dropzone">
            <button className="btn primary" onClick={() => fileRef.current?.click()} disabled={files.length >= 6}>Choose files</button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,application/pdf"
              multiple
              hidden
              onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }}
            />
            <p className="muted" style={{ margin: "10px 0 0", fontSize: 13 }}>Images or PDFs · up to 6</p>
          </div>
          {files.length > 0 && (
            <>
              <div className="chips">
                {files.map((f, i) => (
                  <span className="chip" key={i}>
                    {f.dataUrl.startsWith("data:application/pdf") ? "📄" : "🖼"} {f.name.slice(0, 28)}
                    <button onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} aria-label="Remove">×</button>
                  </span>
                ))}
              </div>
              <button className="btn primary block" onClick={readReceipts} disabled={parsing}>
                {parsing ? "Reading…" : `Read ${files.length} receipt${files.length === 1 ? "" : "s"}`}
              </button>
            </>
          )}
          {parsed && (
            <div className="stack">
              <p className="muted" style={{ margin: 0 }}>Found {parsed.length} items.</p>
              <button className="btn primary block" onClick={save} disabled={parsing || offline}>
                {parsing ? "Saving…" : offline ? "Save (waiting for main PC)" : `Save ${parsed.length} to my usuals`}
              </button>
            </div>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      </details>

      {notice && <div className="banner">{notice}</div>}

      {/* ── Tabs + source pill ─────────────────────────────────────────────────── */}
      <div className="spread">
        <div className="tabs">
          <button className={`tab${tab === "week" ? " active" : ""}`} onClick={() => setTab("week")}>This week</button>
          <button className={`tab${tab === "history" ? " active" : ""}`} onClick={() => setTab("history")}>History</button>
        </div>
        {sourceLabel && (
          <span className="muted" style={{ fontSize: 12, fontWeight: 600, color: source === "live" ? "var(--secondary)" : "var(--muted-fg)" }}>
            {sourceLabel}
          </span>
        )}
      </div>

      {things === null && manualThings.length === 0 && (
        <div className="card center"><p className="muted">Loading your shopping picture…</p></div>
      )}

      {(things !== null || manualThings.length > 0) && tab === "week" && (
        <>
          {/* ── DUE NOW ────────────────────────────────────────────────────────── */}
          <section className="card stack">
            <div className="spread">
              <div>
                <h2 className="cardTitle">Due to reorder ({buckets.due.length})</h2>
                <p className="muted" style={{ margin: "2px 0 0" }}>Items you're overdue to buy — by your own cadence.</p>
              </div>
              {buckets.due.length > 0 && (
                <button className="btn sm" onClick={() => {
                  addListItems(buckets.due.filter(r => r.thing.preferred).map(r => ({ name: r.thing.preferred!.name, category: r.thing.category, quantity: r.thing.typicalQty !== "1" ? r.thing.typicalQty : undefined, sku: r.thing.preferred!.sku })));
                  setNotice(`Added ${buckets.due.length} due items to your list.`);
                }}>
                  Add all to list
                </button>
              )}
            </div>
            {buckets.due.length === 0 ? (
              <p className="muted">Nothing's due right now — nice.</p>
            ) : buckets.due.map((r) => (
              <ThingRow key={r.thing.id} thing={r.thing} reorder={r} onAddToList={onAddToList} expanded={expanded.has(r.thing.id)} onToggle={() => toggle(r.thing.id)} onRemoveManual={removeManualThing} />
            ))}
          </section>

          {/* ── EVERY-SHOP STAPLES ─────────────────────────────────────────────── */}
          <section className="card stack">
            <div className="spread">
              <div>
                <h2 className="cardTitle">Every-shop staples ({buckets.staples.length})</h2>
                <p className="muted" style={{ margin: "2px 0 0" }}>You buy these almost every order.</p>
              </div>
              {buckets.staples.length > 0 && (
                <button className="btn sm" onClick={() => {
                  addListItems(buckets.staples.filter(r => r.thing.preferred).map(r => ({ name: r.thing.preferred!.name, category: r.thing.category, quantity: r.thing.typicalQty !== "1" ? r.thing.typicalQty : undefined, sku: r.thing.preferred!.sku })));
                  setNotice(`Added ${buckets.staples.length} staples to your list.`);
                }}>
                  Add all to list
                </button>
              )}
            </div>
            {buckets.staples.map((r) => (
              <ThingRow key={r.thing.id} thing={r.thing} reorder={r} onAddToList={onAddToList} expanded={expanded.has(r.thing.id)} onToggle={() => toggle(r.thing.id)} onRemoveManual={removeManualThing} />
            ))}
          </section>

          {/* ── COMING UP SOON ─────────────────────────────────────────────────── */}
          <section className="card stack">
            <div className="spread">
              <div>
                <h2 className="cardTitle">Coming up soon ({buckets.soon.length})</h2>
                <p className="muted" style={{ margin: "2px 0 0" }}>Likely due in the next week or two.</p>
              </div>
            </div>
            {buckets.soon.length === 0 ? (
              <p className="muted">Nothing's looming.</p>
            ) : buckets.soon.map((r) => (
              <ThingRow key={r.thing.id} thing={r.thing} reorder={r} onAddToList={onAddToList} expanded={expanded.has(r.thing.id)} onToggle={() => toggle(r.thing.id)} onRemoveManual={removeManualThing} />
            ))}
          </section>

          {/* ── LATER & OCCASIONAL (collapsed) ─────────────────────────────────── */}
          {(buckets.later.length > 0 || buckets.occasional.length > 0) && (
            <section className="card stack">
              <h2 className="cardTitle">Further out</h2>
              {buckets.later.length > 0 && (
                <details open={showAllLater}>
                  <summary>Periodic, not yet due ({buckets.later.length})</summary>
                  <div style={{ marginTop: 8 }}>
                    {buckets.later.slice(0, showAllLater ? undefined : 5).map((r) => (
                      <ThingRow key={r.thing.id} thing={r.thing} reorder={r} onAddToList={onAddToList} expanded={expanded.has(r.thing.id)} onToggle={() => toggle(r.thing.id)} onRemoveManual={removeManualThing} />
                    ))}
                    {!showAllLater && buckets.later.length > 5 && (
                      <button className="linkBtn" onClick={() => setShowAllLater(true)}>Show all {buckets.later.length}</button>
                    )}
                  </div>
                </details>
              )}
              {buckets.occasional.length > 0 && (
                <details open={showOccasional}>
                  <summary>Occasional ({buckets.occasional.length})</summary>
                  <div style={{ marginTop: 8 }}>
                    {buckets.occasional.slice(0, showOccasional ? undefined : 5).map((t) => (
                      <ThingRow key={t.id} thing={t} onAddToList={onAddToList} expanded={expanded.has(t.id)} onToggle={() => toggle(t.id)} onRemoveManual={removeManualThing} />
                    ))}
                    {!showOccasional && buckets.occasional.length > 5 && (
                      <button className="linkBtn" onClick={() => setShowOccasional(true)}>Show all {buckets.occasional.length}</button>
                    )}
                  </div>
                </details>
              )}
            </section>
          )}
        </>
      )}

      {(things !== null || manualThings.length > 0) && tab === "history" && (
        <section className="card stack">
          <input
            type="text"
            placeholder={`Search ${allThings.length} things…`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {things && (
            <p className="muted" style={{ margin: 0, fontSize: 12 }}>
              Built from {things.receiptsImported} receipts · {things.dateRange.from} → {things.dateRange.to}
              {manualThings.length > 0 ? ` · +${manualThings.length} you added` : ""}
            </p>
          )}
          {Object.entries(historyByCategory).map(([cat, items]) => (
            <div key={cat}>
              <div className="catTitle">{cat} ({items.length})</div>
              {items.map((t) => (
                <ThingRow key={t.id} thing={t} onAddToList={onAddToList} expanded={expanded.has(t.id)} onToggle={() => toggle(t.id)} onRemoveManual={removeManualThing} />
              ))}
            </div>
          ))}
          {historyFiltered.length === 0 && <p className="muted">No matches.</p>}
        </section>
      )}
    </div>
  );
}
