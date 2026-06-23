import { useEffect, useMemo, useState } from "react";

import { generatePlan, getUsuals, loadFrequency, loadThings, type FreqData } from "../lib/api";
import { combineThings } from "../lib/cadence";
import { matchCatalogue } from "../lib/catalogue";
import { factsForName } from "../lib/productFacts";
import { currentMonthName, getSuggestionChips, seasonalProduceNow } from "../lib/seasonality";
import { useStore } from "../lib/store";
import type { PlanDay, Thing, Usual } from "../lib/types";
import { ProductName } from "./ProductName";
import { RecipeCompare } from "./RecipeCompare";
import { RecipeDetail } from "./RecipeDetail";

export function PlanWeek() {
  const {
    pantry, brief, setBrief, plan, setPlan, compare, toggleCompare, clearCompare,
    household, setHousehold, usualsCache, manualThings, addListItems,
  } = useStore();
  const [servings, setServings] = useState(2);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCompare, setShowCompare] = useState(false);
  const [showWho, setShowWho] = useState(false);
  const [detail, setDetail] = useState<PlanDay | null>(null);

  // Cadence data so plan ingredients can show which you usually buy / are due.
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

  const chips = getSuggestionChips();
  const month = currentMonthName();
  const seasonal = seasonalProduceNow();

  const appendChip = (text: string) => setBrief(brief.trim().length === 0 ? text : `${brief.trim()}\n${text}`);

  const generate = async () => {
    setLoading(true);
    setError(null);
    clearCompare();
    try {
      const days = await generatePlan({
        pantry: pantry.map((i) => i.name),
        brief,
        monthHint: month,
        seasonalProduce: seasonal,
        servings,
        household,
        usuals: usualsCache,
      });
      setPlan(days);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't generate a plan");
    } finally {
      setLoading(false);
    }
  };

  const compareRecipes = plan.filter((d) => compare.includes(d.recipe.id)).map((d) => d.recipe);

  return (
    <div className="stack">
      <div className="card stack">
        <div>
          <label className="field">Your brief (optional)</label>
          <textarea
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder={`e.g. "Two pasta nights, one fish, one curry. Quick on weeknights."`}
          />
        </div>

        {/* Who's eating — drives the meat main + the veg option */}
        <div>
          <button className="linkBtn" onClick={() => setShowWho((s) => !s)} style={{ padding: 0 }}>
            {showWho ? "▾" : "▸"} Who's eating &amp; diets
          </button>
          {showWho ? (
            <textarea
              value={household}
              onChange={(e) => setHousehold(e.target.value)}
              style={{ marginTop: 8, minHeight: 80 }}
            />
          ) : (
            <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
              Chicken-led main for the meat-eaters (no plain fish) + a veg-or-fish option alongside. Tap to edit.
            </p>
          )}
        </div>

        <div>
          <label className="field">In season now ({month})</label>
          <p className="muted" style={{ margin: 0 }}>{seasonal.slice(0, 6).join(" · ")}</p>
        </div>

        <div>
          <label className="field">Tap to add a suggestion</label>
          <div className="chips">
            {chips.map((c) => (
              <button key={c.label} className="chip suggestion" onClick={() => appendChip(c.prompt)}>{c.label}</button>
            ))}
          </div>
        </div>

        <div className="row">
          <label className="field" style={{ margin: 0 }}>Serves (the meat-eaters)</label>
          <input
            type="number"
            min={1}
            max={10}
            value={servings}
            onChange={(e) => setServings(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
            style={{ width: 80 }}
          />
        </div>

        <button className="btn primary block lg" onClick={generate} disabled={loading}>
          {loading ? "Planning your week…" : plan.length > 0 ? "Re-generate plan" : "Generate 5-day plan"}
        </button>
        {usualsCache.length === 0 && (
          <p className="muted" style={{ margin: 0, fontSize: 12 }}>
            Tip: open the Usuals tab once (with the main PC on) so the planner can lean on what you regularly buy.
          </p>
        )}
        {error && <p className="error">{error}</p>}
      </div>

      {plan.length > 0 && (
        <div className="card">
          <div className="spread" style={{ marginBottom: 12 }}>
            <h2 className="cardTitle">Your week</h2>
            <button className="btn sm" onClick={() => setShowCompare(true)} disabled={compareRecipes.length < 2}>
              ⚖ Compare{compareRecipes.length > 0 ? ` (${compareRecipes.length})` : ""}
            </button>
          </div>
          <p className="muted" style={{ margin: "0 0 12px" }}>Chicken-led main + a veg-or-fish option each day. Tick 2–3 mains to compare.</p>
          <div className="planGrid">
            {plan.map(({ day, recipe, vegOption }) => {
              const sel = compare.includes(recipe.id);
              const ings = recipe.ingredients.map((ing) => ({ ing, facts: factsOf(ing.name) }));
              const usualCount = ings.filter((x) => x.facts.rows.length > 0).length;
              const dueCount = ings.filter((x) => x.facts.cycle?.overdue).length;
              return (
                <div className={`planCard${sel ? " sel" : ""}`} key={day}>
                  <button className="cmpToggle" onClick={() => toggleCompare(recipe.id)} aria-label="Select to compare">
                    <span className={`cbx${sel ? " on" : ""}`}>{sel ? "✓" : ""}</span>
                  </button>
                  <div className="day">{day}</div>
                  <h3>{recipe.title}</h3>
                  <p className="muted" style={{ margin: "0 0 8px" }}>{recipe.description}</p>
                  <div className="planMeta">
                    <span>🍳 {recipe.cuisine}</span>
                    <span>⏱ {recipe.cookTimeMinutes} min</span>
                    <span>📊 {recipe.difficulty}</span>
                    <span>🛒 {recipe.missingIngredients.length} to buy</span>
                    {usualCount > 0 && <span className="tagUsual">✓ {usualCount} regular{usualCount > 1 ? "s" : ""}</span>}
                    {dueCount > 0 && <span className="tagDue">🔁 {dueCount} due</span>}
                  </div>
                  <details className="ingDetails">
                    <summary>Ingredients ({recipe.ingredients.length}) — hover to see your history</summary>
                    <ul className="ingList">
                      {ings.map(({ ing, facts }, i) => (
                        <li key={i} className={ing.have ? "have" : "miss"}>
                          <ProductName name={ing.name} facts={facts} have={ing.have} />
                          {ing.quantity && <span className="ingQty">{ing.quantity}</span>}
                        </li>
                      ))}
                    </ul>
                  </details>
                  {vegOption && (
                    <div className="vegOpt">
                      <span className="vegTag">🥗 Veg</span>
                      <span className="annaTitle">{vegOption.title}</span>
                      {vegOption.description && (
                        <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{vegOption.description}</div>
                      )}
                    </div>
                  )}
                  <button className="btn sm block recipeBtn" onClick={() => setDetail({ day, recipe, vegOption })}>
                    📖 View recipe &amp; method
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showCompare && compareRecipes.length >= 2 && (
        <RecipeCompare recipes={compareRecipes} onClose={() => setShowCompare(false)} />
      )}

      {detail && (
        <RecipeDetail
          day={detail.day}
          recipe={detail.recipe}
          vegOption={detail.vegOption}
          factsOf={factsOf}
          onAddMissing={async (names) => {
            const items = await Promise.all(
              names.map(async (name) => ({ name, category: "Other", sku: (await matchCatalogue(name))?.sku }))
            );
            addListItems(items);
          }}
          onClose={() => setDetail(null)}
        />
      )}
    </div>
  );
}
