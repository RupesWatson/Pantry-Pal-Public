import { useState } from "react";

import { generatePlan } from "../lib/api";
import { currentMonthName, getSuggestionChips, seasonalProduceNow } from "../lib/seasonality";
import { useStore } from "../lib/store";
import { RecipeCompare } from "./RecipeCompare";

export function PlanWeek() {
  const {
    pantry, brief, setBrief, plan, setPlan, compare, toggleCompare, clearCompare,
    household, setHousehold, usualsCache,
  } = useStore();
  const [servings, setServings] = useState(2);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCompare, setShowCompare] = useState(false);
  const [showWho, setShowWho] = useState(false);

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
              Meat main for the meat-eaters + a veg option each day. Tap to edit.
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
          <p className="muted" style={{ margin: "0 0 12px" }}>Meat main + a veg option each day. Tick 2–3 mains to compare.</p>
          <div className="planGrid">
            {plan.map(({ day, recipe, vegOption }) => {
              const sel = compare.includes(recipe.id);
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
                  </div>
                  {vegOption && (
                    <div className="vegOpt">
                      <span className="vegTag">🥗 Veg</span>
                      <span className="annaTitle">{vegOption.title}</span>
                      {vegOption.description && (
                        <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{vegOption.description}</div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showCompare && compareRecipes.length >= 2 && (
        <RecipeCompare recipes={compareRecipes} onClose={() => setShowCompare(false)} />
      )}
    </div>
  );
}
