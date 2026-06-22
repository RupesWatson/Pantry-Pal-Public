import { useState } from "react";

import { getLiveBasket, SAINSBURYS_BASKET_URL } from "../lib/api";
import { useStore } from "../lib/store";
import type { LiveBasket } from "../lib/types";

export function BasketView() {
  const { workingBasket, clearWorkingBasket } = useStore();
  const [live, setLive] = useState<LiveBasket | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getLiveBasket();
      if (res.ok) setLive(res.basket);
      else if ("needsTwoFactor" in res && res.needsTwoFactor) setError(res.message ?? "Sainsbury's needs a verification step.");
      else setError(res.error ?? "Couldn't read your basket.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't reach the basket service.");
    } finally {
      setLoading(false);
    }
  };

  const added = workingBasket.filter((i) => i.status === "added");
  const failed = workingBasket.filter((i) => i.status === "failed");

  return (
    <div className="stack">
      <div className="card stack">
        <div className="spread">
          <div>
            <h2 className="cardTitle">Added this session ({added.length})</h2>
            <p className="muted" style={{ margin: 0 }}>Items Pantry Pal has put in your Sainsbury's basket so far.</p>
          </div>
          {workingBasket.length > 0 && <button className="linkBtn" onClick={clearWorkingBasket}>Clear</button>}
        </div>

        {workingBasket.length === 0 ? (
          <p className="muted">Nothing added yet. Use the shopping list or ask the assistant to add items.</p>
        ) : (
          <div>
            {added.map((i) => (
              <div className="resultRow" key={i.name}>
                <span className="ico">✅</span>
                <div className="meta">
                  <strong>{i.name}</strong>
                  <small>{i.matchedTitle ?? "Added"}</small>
                </div>
                {i.url && <a className="iconBtn" href={i.url} target="_blank" rel="noopener noreferrer">View</a>}
              </div>
            ))}
            {failed.map((i) => (
              <div className="resultRow" key={i.name}>
                <span className="ico">⚠️</span>
                <div className="meta">
                  <strong>{i.name}</strong>
                  <small>{i.error ?? "Couldn't add"}</small>
                </div>
              </div>
            ))}
          </div>
        )}

        <a className="btn primary block lg" href={SAINSBURYS_BASKET_URL} target="_blank" rel="noopener noreferrer">
          Review &amp; checkout in Sainsbury's →
        </a>
        <p className="muted center" style={{ margin: 0 }}>We never check out for you — review and pay yourself.</p>
      </div>

      <div className="card stack">
        <div className="spread">
          <h2 className="cardTitle">Live Sainsbury's trolley</h2>
          <button className="btn sm" onClick={refresh} disabled={loading}>
            {loading ? "Reading…" : "↻ Refresh from Sainsbury's"}
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        {loading && <div className="center"><div className="spinner" /><p className="muted">Logging in and reading your trolley…</p></div>}

        {!loading && live && (
          live.items.length === 0 ? (
            <p className="muted">Your live trolley looks empty (or the page layout wasn't recognised — check selector-drift.log).</p>
          ) : (
            <>
              {live.total && <p style={{ fontWeight: 700, margin: 0 }}>Estimated total: {live.total}</p>}
              <div>
                {live.items.map((it, i) => (
                  <div className="resultRow" key={`${it.title}-${i}`}>
                    <span className="ico">🛒</span>
                    <div className="meta">
                      <strong>{it.title}</strong>
                      <small>{[it.quantity, it.price].filter(Boolean).join(" · ") || " "}</small>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )
        )}
        {!loading && !live && !error && (
          <p className="muted">Tap refresh to pull your real basket contents and total straight from Sainsbury's.</p>
        )}
      </div>
    </div>
  );
}
