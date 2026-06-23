import { useState } from "react";

import type { VegOption, Recipe, WeekdayKey } from "../lib/types";
import type { Facts } from "./HoverInfo";
import { ProductName } from "./ProductName";

const DAY_LONG: Record<WeekdayKey, string> = {
  Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday",
};

/**
 * Full recipe sheet — the actual thing you cook from: ingredients (with your
 * buy-history on hover), the step-by-step method, and the vegetarian option
 * alongside. Opened by clicking a day in the plan.
 */
export function RecipeDetail({
  day, recipe, vegOption, factsOf, onAddMissing, onClose,
}: {
  day: WeekdayKey;
  recipe: Recipe;
  vegOption?: VegOption | null;
  factsOf: (name: string) => Facts;
  onAddMissing: (names: string[]) => void;
  onClose: () => void;
}) {
  const [added, setAdded] = useState(false);
  const missing = recipe.missingIngredients ?? [];

  const addMissing = () => {
    if (missing.length === 0) return;
    onAddMissing(missing);
    setAdded(true);
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet recipeSheet" onClick={(e) => e.stopPropagation()}>
        <div className="spread" style={{ marginBottom: 6 }}>
          <div>
            <div className="day">{DAY_LONG[day]}</div>
            <h2 className="cardTitle" style={{ fontSize: 22, marginTop: 2 }}>{recipe.title}</h2>
          </div>
          <button className="linkBtn" onClick={onClose}>Close</button>
        </div>

        {recipe.description && <p className="muted" style={{ marginTop: 0 }}>{recipe.description}</p>}

        <div className="planMeta" style={{ marginBottom: 14 }}>
          <span>🍳 {recipe.cuisine}</span>
          <span>⏱ {recipe.cookTimeMinutes} min</span>
          <span>📊 {recipe.difficulty}</span>
          <span>🍽 Serves {recipe.servings}</span>
        </div>

        <div className="recipeBody">
          <section className="recipeIngredients">
            <div className="spread">
              <h3 className="recipeH3">Ingredients</h3>
              {missing.length > 0 && (
                <button className="btn sm" onClick={addMissing} disabled={added}>
                  {added ? "✓ Added" : `+ Add ${missing.length} missing to list`}
                </button>
              )}
            </div>
            <ul className="ingList">
              {recipe.ingredients.map((i, idx) => (
                <li key={idx} className={i.have ? "have" : "miss"}>
                  <ProductName name={i.name} facts={factsOf(i.name)} have={i.have} />
                  {i.quantity && <span className="ingQty">{i.quantity}</span>}
                </li>
              ))}
            </ul>
            <p className="muted" style={{ fontSize: 11, marginTop: 8 }}>
              <span className="statusDot due" style={{ display: "inline-block" }} /> due to reorder ·
              <span className="statusDot usual" style={{ display: "inline-block", marginLeft: 6 }} /> one of your regulars ·
              faded = you already have it
            </p>
          </section>

          <section className="recipeMethod">
            <h3 className="recipeH3">Method</h3>
            {recipe.steps.length === 0 ? (
              <p className="muted">No method was provided for this recipe.</p>
            ) : (
              <ol className="methodList">
                {recipe.steps.map((s, idx) => (
                  <li key={idx}><span className="stepNo">{idx + 1}</span><span>{s}</span></li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {vegOption && (
          <section className="vegOption">
            <h3 className="recipeH3">🥗 Veg option — {vegOption.title}</h3>
            {vegOption.description && <p className="muted" style={{ marginTop: 0 }}>{vegOption.description}</p>}
            {vegOption.ingredients?.length > 0 && (
              <ul className="ingList">
                {vegOption.ingredients.map((i, idx) => (
                  <li key={idx} className={i.have ? "have" : "miss"}>
                    <ProductName name={i.name} facts={factsOf(i.name)} have={i.have} />
                    {i.quantity && <span className="ingQty">{i.quantity}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
