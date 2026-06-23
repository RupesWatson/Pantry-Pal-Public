import { useEffect, useRef, useState } from "react";

import { addToBasket, buildShoppingList, generatePlan, getLiveBasket, getUsuals, loadThings } from "../lib/api";
import { runAgent, type AgentHandlers, type ToolName } from "../lib/agent";
import { combineThings } from "../lib/cadence";
import { searchCatalogue } from "../lib/catalogue";
import { findMyProduct } from "../lib/productMatch";
import type { ManualThingSpec, Usual } from "../lib/types";
import { currentMonthName, seasonalProduceNow } from "../lib/seasonality";
import { useStore } from "../lib/store";
import type { ChatMessage, Thing } from "../lib/types";

interface Line {
  id: number;
  kind: "user" | "assistant" | "tool";
  text?: string;
  label?: string;
  status?: "running" | "done" | "error";
}

const TOOL_LABEL: Record<ToolName, string> = {
  generate_plan: "Planning the week",
  build_shopping_list: "Building the shopping list",
  add_to_shopping_list: "Adding to your list",
  remove_from_shopping_list: "Updating the list",
  find_my_product: "Finding your usual product",
  search_catalogue: "Searching the Sainsbury's catalogue",
  remember_product: "Remembering for next time",
  add_to_basket: "Adding to Sainsbury's basket",
  get_basket: "Reading your basket",
};

const SUGGESTIONS = [
  "We've run out of olive oil",
  "We're low on washing up liquid",
  "What's due to reorder?",
  "Plan a quick week",
];

type View = "kitchen" | "plan" | "list" | "basket";

// Minimal typing for the browser SpeechRecognition API (not in lib.dom).
type SpeechRec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; };

export function AssistantPanel({ onClose, onNavigate }: { onClose: () => void; onNavigate: (v: View) => void }) {
  const store = useStore();
  const storeRef = useRef(store);
  storeRef.current = store;

  const thingsRef = useRef<Thing[]>([]);
  const usualsRef = useRef<Usual[]>([]);
  useEffect(() => {
    void loadThings().then((t) => { if (t?.things) thingsRef.current = t.things; });
    void getUsuals().then((u) => { usualsRef.current = u.usuals; });
  }, []);

  const [lines, setLines] = useState<Line[]>([]);
  const [convo, setConvo] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const idRef = useRef(0);
  const bodyRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<SpeechRec | null>(null);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const SpeechRecognition = (typeof window !== "undefined" && ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)) || null;

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: "smooth" });
  }, [lines]);

  const push = (line: Omit<Line, "id">): number => {
    const id = ++idRef.current;
    setLines((prev) => [...prev, { ...line, id }]);
    return id;
  };
  const update = (id: number, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const toggleMic = () => {
    if (!SpeechRecognition) return;
    if (listening) { recRef.current?.stop(); return; }
    const rec: SpeechRec = new SpeechRecognition();
    rec.lang = "en-GB";
    rec.interimResults = true;
    rec.continuous = false;
    const base = input.trim() ? input.trim() + " " : "";
    rec.onresult = (e) => {
      let transcript = "";
      for (let i = 0; i < e.results.length; i++) {
        const alt = e.results[i]?.[0];
        if (alt) transcript += alt.transcript;
      }
      setInput(base + transcript);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const getContext = (): Record<string, unknown> => {
    const s = storeRef.current;
    return {
      household: s.household,
      pantry: s.pantry.map((i) => i.name),
      brief: s.brief,
      plan: s.plan.map((d) => ({ day: d.day, title: d.recipe.title, missing: d.recipe.missingIngredients })),
      shoppingList: s.shoppingList.map((i) => ({ name: i.name, quantity: i.quantity, ticked: i.checked })),
      workingBasket: s.workingBasket.map((i) => ({ name: i.name, status: i.status })),
      knownProductsCount: thingsRef.current.length,
      rememberedItems: s.manualThings.map((t) => ({ thing: t.thing, product: t.preferred?.name, everyDays: t.intervalDays })),
      month: currentMonthName(),
      seasonalProduce: seasonalProduceNow(),
    };
  };

  const executeTool: AgentHandlers["executeTool"] = async (tool, input) => {
    const s = storeRef.current;
    const args = (input ?? {}) as Record<string, unknown>;
    switch (tool) {
      case "generate_plan": {
        const brief = typeof args.brief === "string" && args.brief ? args.brief : s.brief;
        if (typeof args.brief === "string" && args.brief) s.setBrief(args.brief);
        const days = await generatePlan({
          pantry: s.pantry.map((i) => i.name),
          brief,
          monthHint: currentMonthName(),
          seasonalProduce: seasonalProduceNow(),
          servings: 2,
          household: s.household,
          usuals: s.usualsCache,
        });
        s.setPlan(days);
        onNavigate("plan");
        return { ok: days.length > 0, summary: `Planned ${days.length} days`, data: { days: days.map((d) => `${d.day}: ${d.recipe.title}`) } };
      }
      case "build_shopping_list": {
        if (s.plan.length === 0) return { ok: false, summary: "No plan yet", data: { error: "No weekly plan exists. Generate a plan first." } };
        const items = await buildShoppingList({
          recipes: s.plan.flatMap((d) => {
            const fmt = (i: { name: string; quantity?: string }) => (i.quantity ? `${i.quantity} ${i.name}` : i.name);
            const entries = [{ title: d.recipe.title, ingredients: d.recipe.ingredients.map(fmt) }];
            if (d.vegOption?.ingredients?.length) {
              entries.push({ title: `${d.vegOption.title} (veg option)`, ingredients: d.vegOption.ingredients.map(fmt) });
            }
            return entries;
          }),
          pantry: s.pantry.map((i) => i.name),
        });
        s.setShoppingList(items);
        onNavigate("list");
        return { ok: true, summary: `${items.length} items`, data: { items: items.map((i) => i.name) } };
      }
      case "find_my_product": {
        const query = String(args.query ?? "");
        const m = findMyProduct(query, combineThings(thingsRef.current, s.manualThings), usualsRef.current);
        return {
          ok: true,
          summary: m.found
            ? `${m.product?.name ?? m.thing}${m.source === "history" ? " (from history)" : ""}`
            : `no usual product for "${query}"`,
          data: m,
        };
      }
      case "search_catalogue": {
        const query = String(args.query ?? "");
        const results = await searchCatalogue(query, 8);
        return {
          ok: results.length > 0,
          summary: results.length ? `${results.length} match${results.length === 1 ? "" : "es"} for "${query}"` : `nothing for "${query}"`,
          data: { results },
        };
      }
      case "remember_product": {
        const t = s.rememberThing(args as unknown as ManualThingSpec);
        return {
          ok: true,
          summary: `Remembered ${t.thing}${t.intervalDays ? ` (~every ${t.intervalDays}d)` : ""}`,
          data: { thing: t.thing, product: t.preferred?.name, intervalDays: t.intervalDays },
        };
      }
      case "add_to_shopping_list": {
        const items = (args.items as { name: string; category?: string; quantity?: string; sku?: string }[]) ?? [];
        s.addListItems(items);
        onNavigate("list");
        return { ok: true, summary: items.map((i) => i.name).join(", ").slice(0, 60), data: { added: items } };
      }
      case "remove_from_shopping_list": {
        const names = (args.names as string[]) ?? [];
        s.removeListItems(names);
        return { ok: true, summary: `Removed ${names.length}`, data: { removed: names } };
      }
      case "add_to_basket": {
        const raw = (args.items as { name: string; category?: string; sku?: string; quantity?: string }[]) ?? [];
        const items = raw.map((i) => ({ name: i.name, category: i.category, url: i.sku, quantity: i.quantity }));
        const res = await addToBasket(items);
        if (res.ok) {
          s.recordBasketResults(res.results);
          onNavigate("basket");
          return { ok: true, summary: `${res.summary.matched}/${res.summary.total} added`, data: res.results.map((r) => ({ item: r.item, matched: r.matched, matchedTitle: r.matchedTitle })) };
        }
        if ("needsTwoFactor" in res) return { ok: false, summary: "2FA needed", data: { needsTwoFactor: true, message: res.message } };
        return { ok: false, summary: "Failed", data: { error: res.error } };
      }
      case "get_basket": {
        const res = await getLiveBasket();
        onNavigate("basket");
        if (res.ok) return { ok: true, summary: `${res.basket.count} lines`, data: res.basket };
        return { ok: false, summary: "Couldn't read basket", data: res };
      }
      default:
        return { ok: false, summary: "Unknown tool", data: { error: `Unknown tool ${tool}` } };
    }
  };

  const send = async (text: string) => {
    const msg = text.trim();
    if (!msg || busy) return;
    if (listening) recRef.current?.stop();
    setInput("");
    push({ kind: "user", text: msg });
    setBusy(true);
    const handlers: AgentHandlers = {
      getContext,
      onAssistantText: (t) => push({ kind: "assistant", text: t }),
      onToolStart: (tool) => String(push({ kind: "tool", label: TOOL_LABEL[tool] ?? tool, status: "running" })),
      onToolFinish: (id, ok, summary) =>
        update(Number(id), summary ? { status: ok ? "done" : "error", label: summary } : { status: ok ? "done" : "error" }),
      executeTool,
    };
    try {
      const updated = await runAgent([...convo, { role: "user", content: msg }], handlers);
      setConvo(updated);
    } catch (e) {
      push({ kind: "assistant", text: `Sorry — ${e instanceof Error ? e.message : "something went wrong"}.` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="assistant">
      <div className="asstHead">
        <div>
          <h3>Assistant</h3>
          <small>Tell me what you've run out of</small>
        </div>
        <button className="linkBtn" onClick={onClose}>Hide</button>
      </div>

      <div className="asstBody" ref={bodyRef}>
        {lines.length === 0 && (
          <div className="msg assistant">
            Hi! Tell me what you've run out of or are low on — say it or type it — and I'll add the exact
            product you usually buy to next week's list. I can also plan meals and fill your basket.
          </div>
        )}
        {lines.map((l) =>
          l.kind === "tool" ? (
            <div key={l.id} className="toolEvent">
              <span className="ic">{l.status === "running" ? "⏳" : l.status === "done" ? "✅" : "⚠️"}</span>
              {l.label}
            </div>
          ) : (
            <div key={l.id} className={`msg ${l.kind}`}>{l.text}</div>
          )
        )}
        {busy && <div className="toolEvent"><span className="ic">⏳</span>Thinking…</div>}
      </div>

      {lines.length === 0 && (
        <div className="suggestRow">
          {SUGGESTIONS.map((s) => (
            <button key={s} onClick={() => send(s)} disabled={busy}>{s}</button>
          ))}
        </div>
      )}

      <div className="asstFoot">
        {SpeechRecognition && (
          <button
            className={`micBtn${listening ? " listening" : ""}`}
            onClick={toggleMic}
            title={listening ? "Stop" : "Speak"}
            aria-label={listening ? "Stop dictation" : "Start dictation"}
          >
            {listening ? "■" : "🎤"}
          </button>
        )}
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={listening ? "Listening…" : "Say or type what you need…"}
          rows={1}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(input);
            }
          }}
        />
        <button className="btn primary" onClick={() => void send(input)} disabled={busy || !input.trim()}>
          Send
        </button>
      </div>
    </aside>
  );
}
