import type { VercelRequest, VercelResponse } from "@vercel/node";

import { callClaude, extractJson, randomId, readJsonBody } from "./_lib/anthropic.js";

type Body = {
  pantry?: string[];
  brief?: string;
  monthHint?: string;
  seasonalProduce?: string[];
  servings?: number;
  household?: string;
  usuals?: string[]; // product names the household regularly buys
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;

const DEFAULT_HOUSEHOLD =
  "Cooking dinner for a household of three. " +
  "The two meat-eaters share the same main; both prefer chicken, and one prefers chicken breast when there's a choice. " +
  "One of them doesn't eat fish except breaded fish, so the shared main should be meat — usually chicken — and never plain fish (breaded fish is fine occasionally). " +
  "The third person is pescatarian (vegetarian but also eats fish), so their option alongside can be vegetarian or fish. " +
  "The freezer usually holds large packets of chicken tenders, handy for a quick main and already in stock.";

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "method not allowed" });
    return;
  }
  try {
    const {
      pantry = [],
      brief = "",
      monthHint,
      seasonalProduce = [],
      servings,
      household = DEFAULT_HOUSEHOLD,
      usuals = [],
    } = readJsonBody<Body>(req);

    const prompt = `You are planning a five-day weekday dinner plan (Monday to Friday) for one household.

Who's eating:
${household}

Each day has TWO parts:
1. "recipe" — the MAIN meal for the meat-eaters, serves ${servings ?? 2}. Built for their tastes above: meat-based and chicken-led (favour chicken, and chicken breast where there's a choice), with other meats for variety. NEVER plain/un-breaded fish (one of them won't eat it); breaded fish (e.g. fish fingers / breaded fillets) is fine occasionally. A proper cooked dinner with full steps.
2. "vegOption" — what the pescatarian (vegetarian or fish) has alongside: a SIMPLE veg or fish dish with minimal or no cooking. Where it makes sense, reuse components from the main (e.g. share the roasted veg, salad base, grains) so it's easy and nothing is wasted. Give just a short title, a one-line description, and its ingredient list — no elaborate method.

User's pantry / fridge inventory:
${pantry.length > 0 ? pantry.join(", ") : "(empty — assume they'll shop for everything)"}

The household REGULARLY BUYS these products and likes these brands/ingredients:
${usuals.length > 0 ? usuals.slice(0, 25).join(", ") : "(not known yet)"}

Plan brief (read carefully and honour it):
"""
${brief.trim() || "(no specific brief — design a balanced, varied weekday plan)"}
"""

${monthHint ? `Current month: ${monthHint}.` : ""}
${seasonalProduce.length > 0 ? `In-season UK produce to favour where it fits: ${seasonalProduce.join(", ")}.` : ""}

Rules:
- Produce exactly 5 days, Mon–Fri. Each main must be DISTINCT (no repeats or near-duplicates).
- MIX familiar and new: about half the mains should feel FAMILIAR — built around the regular products / tastes above (they lean Italian, organic, own-brand) — and the rest should be NEW ideas for variety.
- Vary cuisine and cooking method across the week, but keep mains within the meat-eaters' tastes above (chicken-led; other meats for variety; no plain fish; breaded fish OK occasionally).
- vegOption must suit the pescatarian — vegetarian OR fish (not meat).
- On about one day, build a quick main around the chicken tenders that are usually in their freezer; mark those tenders have:true and keep them OUT of missingIngredients (no need to shop for them).
- Lean on pantry items to minimise shopping where realistic; a sensible amount of fresh-buy is fine.
- For each ingredient set "have" true ONLY if it clearly matches the pantry list; otherwise false.
- "missingIngredients" lists main-recipe ingredients NOT in the pantry.
- "difficulty" must be one of: Easy, Medium, Hard. Steps are clear strings with no leading numbers.
- "quantity" is short and human-readable, e.g. "2 cups", "1 clove", "400g".

Respond ONLY with JSON matching this shape, no commentary or markdown fences:
{"days":[{"day":"Mon","recipe":{"id":"string","title":"string","description":"string","cuisine":"string","difficulty":"string","cookTimeMinutes":number,"servings":number,"ingredients":[{"name":"string","quantity":"string","have":boolean}],"steps":["string"],"missingIngredients":["string"]},"vegOption":{"title":"string","description":"string","ingredients":[{"name":"string","quantity":"string","have":boolean}]}}]}
The "day" values must be exactly: Mon, Tue, Wed, Thu, Fri (in that order).`;

    const text = await callClaude({ content: [{ type: "text", text: prompt }], maxTokens: 6000 });
    const json = extractJson(text) as { days?: unknown[] };
    const rawDays = Array.isArray(json.days) ? json.days : [];

    const days = WEEKDAYS.map((day) => {
      const entry = rawDays.find((d) => (d as { day?: string }).day === day) as
        | { day?: string; recipe?: Record<string, unknown>; vegOption?: unknown }
        | undefined;
      const recipe = entry?.recipe;
      if (!recipe) return null;
      if (!recipe.id || typeof recipe.id !== "string") recipe.id = randomId();
      return { day, recipe, vegOption: entry?.vegOption ?? null };
    }).filter(Boolean);

    res.status(200).json({ days });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "plan failed" });
  }
}
