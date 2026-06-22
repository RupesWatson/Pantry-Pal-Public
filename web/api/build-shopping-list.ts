import type { VercelRequest, VercelResponse } from "@vercel/node";

import { CATEGORIES, callClaude, extractJson, readJsonBody } from "./_lib/anthropic.js";

type Body = {
  recipes?: { title: string; ingredients: string[] }[];
  pantry?: string[];
};

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "method not allowed" });
    return;
  }
  try {
    const { recipes = [], pantry = [] } = readJsonBody<Body>(req);
    if (recipes.length === 0) {
      res.status(200).json({ items: [] });
      return;
    }

    const prompt = `You are a grocery-shopping assistant. The user has planned these recipes:
${recipes.map((r) => `- ${r.title}: ${r.ingredients.join(", ")}`).join("\n")}

The user already has these items in their pantry/fridge:
${pantry.length > 0 ? pantry.join(", ") : "(nothing)"}

Produce a consolidated shopping list of ONLY the ingredients the user still needs to buy.
Rules:
- Combine duplicate ingredients across recipes into a single entry, ADDING UP the amounts needed across all the recipes.
- Give each item a realistic "quantity" to BUY at a UK supermarket — a shopping amount, not a recipe amount. Round up to what's actually sold:
  - loose/weighed produce → a weight or count, e.g. "500g", "1kg", "6" (onions), "3" (peppers)
  - things sold in packs/bunches/bags → the pack, e.g. "1 bunch" (asparagus), "1 bag" (spinach), "1 pack" (chicken thighs), "2 tins", "1 dozen"
  - herbs/garlic → "1 bulb" garlic, "1 pack" fresh herbs
- The quantity must be specific. Never leave it blank or vague. If unsure, give a sensible single pack/amount.
- Exclude anything the user already has (match generously — "tomatoes" covers "tomato").
- Assume the user already has very basic staples like water, salt, and pepper; do not list those.
- Assign each item a category from this exact list: ${CATEGORIES}.
- "recipes" is the list of planned recipe titles that need this item.

Respond ONLY with JSON matching this shape, with no commentary or markdown fences:
{"items":[{"name":"string","quantity":"string","category":"string","recipes":["string"]}]}`;

    const text = await callClaude({ content: [{ type: "text", text: prompt }], maxTokens: 4096 });
    const json = extractJson(text) as { items?: unknown };
    res.status(200).json({ items: Array.isArray(json.items) ? json.items : [] });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "shopping list failed" });
  }
}
