import type { Recipe } from "../lib/types";

export function RecipeCompare({ recipes, onClose }: { recipes: Recipe[]; onClose: () => void }) {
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
                      {i.name}{i.quantity ? ` — ${i.quantity}` : ""}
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
