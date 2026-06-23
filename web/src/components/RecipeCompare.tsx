import { useEffect, useMemo, useState } from "react";

import { getUsuals, loadFrequency, loadThings, type FreqData } from "../lib/api";
import { combineThings } from "../lib/cadence";
import { factsForName } from "../lib/productFacts";
import { useStore } from "../lib/store";
import type { Recipe, Thing, Usual } from "../lib/types";
import { ProductName } from "./ProductName";

export function RecipeCompare({ recipes, onClose }: { recipes: Recipe[]; onClose: () => void }) {
  const { manualThings } = useStore();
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
  const factsOf = (name: string) => factsForName(name, allThings, usuals, freq);

  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 880 }}>
        <div className="spread" style={{ marginBottom: 14 }}>
          <h2 className="cardTitle" style={{ fontSize: 20 }}>Compare {recipes.length} recipes</h2>
          <button className="linkBtn" onClick={onClose}>Close</button>
        </div>
        <div className="cmpGrid">
          {recipes.map((r) => {
            const have = r.ingredients.filter((i) => i.have).length;
            return (
              <div className="cmpCol" key={r.id}>
                <h3>{r.title}</h3>
                <div className="kv"><span>Cuisine</span><span>{r.cuisine}</span></div>
                <div className="kv"><span>Time</span><span>{r.cookTimeMinutes} min</span></div>
                <div className="kv"><span>Difficulty</span><span>{r.difficulty}</span></div>
                <div className="kv"><span>Serves</span><span>{r.servings}</span></div>
                <div className="kv"><span>Steps</span><span>{r.steps.length}</span></div>
                <div className="kv"><span>You have</span><span>{have}/{r.ingredients.length} items</span></div>
                <div className="kv" style={{ marginTop: 6 }}><span>Need to buy</span><span>{r.missingIngredients.length}</span></div>
                <ul>
                  {r.ingredients.map((i, idx) => (
                    <li key={idx} className={i.have ? "" : "miss"}>
                      <ProductName name={i.name} facts={factsOf(i.name)} have={i.have} />
                      {i.quantity ? <span className="ingQty">{i.quantity}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
