import { useEffect, useState } from "react";

import { PantryScan } from "./components/PantryScan";
import { PlanWeek } from "./components/PlanWeek";
import { ShoppingList } from "./components/ShoppingList";
import { BasketView } from "./components/BasketView";
import { Usuals } from "./components/Usuals";
import { Offers } from "./components/Offers";
import { Landing } from "./components/Landing";
import { AssistantPanel } from "./components/AssistantPanel";
import { getSessionStatus } from "./lib/api";
import { useStore } from "./lib/store";
import { usePersistedState } from "./lib/usePersistedState";
import type { SessionStatus } from "./lib/types";

type View = "kitchen" | "plan" | "list" | "usuals" | "offers" | "basket";

const NAV: { key: View; label: string; ico: string }[] = [
  { key: "kitchen", label: "Kitchen", ico: "🧺" },
  { key: "plan", label: "Plan", ico: "📅" },
  { key: "list", label: "Shopping list", ico: "📝" },
  { key: "usuals", label: "Usuals", ico: "🧾" },
  { key: "offers", label: "Offers", ico: "🔖" },
  { key: "basket", label: "Basket", ico: "🛒" },
];

const TITLES: Record<View, { title: string; sub: string }> = {
  kitchen: { title: "Your kitchen", sub: "Scan what you already have so it stays off the list." },
  plan: { title: "Plan the week", sub: "A distinct Mon–Fri plan from your brief, pantry and the season." },
  list: { title: "Shopping list", sub: "Build it from your plan and add to the basket as you go." },
  usuals: { title: "Your usuals", sub: "Upload receipts so Claude remembers what you regularly buy." },
  offers: { title: "On offer this week", sub: "This week's Sainsbury's offers, matched to what you usually buy." },
  basket: { title: "Sainsbury's basket", sub: "What you've added this session, and your live trolley." },
};

export function App() {
  const { shoppingList, workingBasket, reset } = useStore();
  const [entered, setEntered] = usePersistedState("pp_entered", false);
  const [view, setView] = useState<View>("kitchen");
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [session, setSession] = useState<SessionStatus | null>(null);
  // No basket service configured → running on sample data (AI features still work).
  const basketConfigured = Boolean(import.meta.env.VITE_BASKET_API_URL);
  const [demoDismissed, setDemoDismissed] = usePersistedState("pp_demo_dismissed", false);

  useEffect(() => {
    let alive = true;
    const tick = () => getSessionStatus().then((s) => alive && setSession(s));
    tick();
    const id = setInterval(tick, 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const addedCount = workingBasket.filter((i) => i.status === "added").length;
  const listCount = shoppingList.filter((i) => !i.checked).length;
  const { title, sub } = TITLES[view];

  if (!entered) return <Landing onEnter={() => setEntered(true)} />;

  return (
    <div className="layout">
      <aside className="sidebar">
        <button className="brand" onClick={() => setEntered(false)} title="Back to welcome page">
          <span className="logo">🥕</span>
          <div>
            <h1>Pantry Pal</h1>
            <small>Shopping assistant</small>
          </div>
        </button>
        {NAV.map((n) => (
          <button key={n.key} className={`navItem${view === n.key ? " active" : ""}`} onClick={() => setView(n.key)}>
            <span className="ico">{n.ico}</span>
            {n.label}
            {n.key === "list" && listCount > 0 && <span className="badge">{listCount}</span>}
            {n.key === "basket" && addedCount > 0 && <span className="badge">{addedCount}</span>}
          </button>
        ))}
        <div className="spacer" />
        <div className="sessionDot">
          <span className={`dot${session?.busy ? " busy" : session?.loggedIn ? " on" : ""}`} />
          {session?.busy ? "Working…" : session?.loggedIn ? "Signed in to Sainsbury's" : "Not signed in"}
        </div>
        <button className="navItem" onClick={() => { if (confirm("Start over? This clears everything.")) { reset(); setView("kitchen"); } }}>
          <span className="ico">↺</span>
          Start over
        </button>
      </aside>

      <div className="content">
        <div className="main">
          {!basketConfigured && !demoDismissed && (
            <div className="demoBanner">
              <span>
                🧪 <strong>Demo mode</strong> — meal planning, recipes and the assistant run on your Anthropic key;
                the products shown are sample data. To fill a real Sainsbury's basket, connect the basket service (see the README).
              </span>
              <button className="linkBtn" onClick={() => setDemoDismissed(true)}>Dismiss</button>
            </div>
          )}
          <div className="topbar">
            <div>
              <h2>{title}</h2>
              <div className="sub">{sub}</div>
            </div>
            <div className="topActions">
              <button className="pill" onClick={() => setView("basket")} title="View basket">
                🛒 Basket {addedCount > 0 && <span className="n">{addedCount}</span>}
              </button>
              <button className="btn sm" onClick={() => setAssistantOpen((o) => !o)}>
                💬 Assistant
              </button>
            </div>
          </div>

          {view === "kitchen" && <PantryScan />}
          {view === "plan" && <PlanWeek />}
          {view === "list" && <ShoppingList />}
          {view === "usuals" && <Usuals />}
          {view === "offers" && <Offers />}
          {view === "basket" && <BasketView />}
        </div>
      </div>

      {assistantOpen && (
        <>
          <div className="asstBackdrop" onClick={() => setAssistantOpen(false)} />
          <AssistantPanel onClose={() => setAssistantOpen(false)} onNavigate={(v) => setView(v)} />
        </>
      )}
    </div>
  );
}
