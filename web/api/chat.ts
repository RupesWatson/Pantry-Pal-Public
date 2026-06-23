import type { VercelRequest, VercelResponse } from "@vercel/node";

import { readJsonBody } from "./_lib/anthropic.js";

type Body = { messages?: unknown[]; context?: Record<string, unknown> };

const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6";

// Tool definitions. Execution happens CLIENT-side (the client owns the store and
// calls the basket service directly, since a basket op can outlast a serverless
// function). This handler only runs one Claude turn and returns its output.
const TOOLS = [
  {
    name: "generate_plan",
    description: "Generate a fresh 5-day (Mon–Fri) meal plan. Use when the user wants a new plan or changes the brief.",
    input_schema: {
      type: "object",
      properties: { brief: { type: "string", description: "What kind of week the user wants (cuisine, dietary, time constraints)." } },
    },
  },
  {
    name: "build_shopping_list",
    description: "Turn the current meal plan into a consolidated shopping list (excludes pantry items). Requires a plan to exist.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "add_to_shopping_list",
    description: "Add one or more items to the shopping list (next week's shop — NOT the live basket). Prefer the exact product name from find_my_product, and include a quantity.",
    input_schema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string", description: "Full product name (use find_my_product's exact name when known)." },
              category: { type: "string" },
              quantity: { type: "string", description: "e.g. '1 bottle', '500ml', '2' — sized for a 3-person household and matching what they usually buy." },
              sku: { type: "string", description: "find_my_product's 'sku' when known — lets the basket add this exact product by URL instead of a fragile name search. Always pass it through when you have it." },
            },
            required: ["name"],
          },
        },
      },
      required: ["items"],
    },
  },
  {
    name: "find_my_product",
    description:
      "Look up the SPECIFIC Sainsbury's product the household has bought before for a generic item (e.g. 'washing up liquid', 'extra virgin olive oil'). Searches their FULL buying history: first the clustered regulars (with reorder cadence, SKU and typical quantity), then — if not found there — every product on their past receipts. Returns the exact product name, size, last price, when last bought, times bought, and a 'source' field ('things' = a tracked regular; 'history' = found in past receipts). ALWAYS call this before adding a 'we've run out of X / running low on X' item, so you add the exact product they actually buy.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "The generic item the user mentioned." } },
      required: ["query"],
    },
  },
  {
    name: "search_catalogue",
    description:
      "Search the FULL live Sainsbury's catalogue (5000+ products Cowork scrapes weekly) for a product the household has NOT bought before — i.e. when find_my_product returns nothing, or the user asks for something new/specific, or you need a real product for a recipe ingredient. Returns matching products with their exact name, current price, Nectar price, and sku (use the sku to add the exact product to the list/basket). Pick the best match (right size/type) and confirm it with the user.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "What to look for, e.g. 'harissa paste', 'gluten free pasta', 'oat milk'." } },
      required: ["query"],
    },
  },
  {
    name: "remember_product",
    description:
      "Remember a product / cupboard item the household reorders — ESPECIALLY ones not in the receipt data (olive oil, washing-up liquid, herbs, spices, cleaning products). Records the brand they buy and how often they rebuy it, so from now on it appears in 'Due to reorder' on schedule. Use when: the user names their usual brand for a not-found item, OR tells you a reorder frequency ('we get X about every 2 months'), OR registers a cupboard staple. This does NOT add it to this week's list — also call add_to_shopping_list if they need it now.",
    input_schema: {
      type: "object",
      properties: {
        thing: { type: "string", description: "Short generic name, e.g. 'Olive oil', 'Washing up liquid'." },
        product: { type: "string", description: "The specific product/brand they buy, if they told you." },
        category: { type: "string", description: "Best-fit category (Pantry, Household, Condiments, etc.)." },
        intervalDays: { type: "number", description: "How often they rebuy it in days, e.g. 60 for ~every 2 months. Convert phrases like 'every couple of months' to days." },
        lastBought: { type: "string", description: "ISO date (YYYY-MM-DD) they last bought it, if known." },
      },
      required: ["thing"],
    },
  },
  {
    name: "remove_from_shopping_list",
    description: "Remove items from the shopping list by name.",
    input_schema: {
      type: "object",
      properties: { names: { type: "array", items: { type: "string" } } },
      required: ["names"],
    },
  },
  {
    name: "add_to_basket",
    description:
      "Add items to the user's LIVE Sainsbury's basket (real action). This is slow (a real browser). Confirm with the user before adding more than a few items at once.",
    input_schema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              category: { type: "string" },
              sku: { type: "string", description: "find_my_product's 'sku' when known — adds this exact product by URL (reliable) instead of a name search." },
              quantity: { type: "string", description: "How many to add, e.g. '2'. Defaults to 1." },
            },
            required: ["name"],
          },
        },
      },
      required: ["items"],
    },
  },
  {
    name: "get_basket",
    description: "Read the user's live Sainsbury's trolley (items, quantities, prices, total).",
    input_schema: { type: "object", properties: {} },
  },
];

function systemPrompt(context: Record<string, unknown>): string {
  return `You are Pantry Pal's shopping assistant for a 3-person UK household that shops at Sainsbury's: the meat-eaters eat meat and prefer chicken (one prefers chicken breast, eats fish only if breaded); the third is pescatarian (vegetarian + fish). They usually keep large packets of chicken tenders (from Costco) in the freezer. You help plan meals, build the weekly shopping list, answer cooking questions, and fill the Sainsbury's basket using the available tools.

CORE BEHAVIOUR — capturing "we've run out / running low" or any "add X":
This is your most important job. When the user mentions they've run out of, are low on, or want to add something:
1. Call find_my_product with the item. It searches their WHOLE buying history — tracked regulars first, then every past receipt — and returns the EXACT product they buy (brand + size + last price + when last bought + typicalQty), plus a "source" field.
2. Add THAT product to the shopping list (next week's shop) with add_to_shopping_list. Pass its "sku" through when present so it can be added by exact product later.
   - If source is "history" (found in past receipts but not a tracked regular), still add the exact product, and you may note "you last bought this on <lastBought>". There's no SKU for these — that's fine, name is enough.

QUANTITY — always set a sensible default and invite a change:
- Use find_my_product's "typicalQty" as the default amount — this is how many they USUALLY buy per order (already 1 for single/packaged items like toilet roll, and the real number for multi-buys like tinned tomatoes).
- If typicalQty is unknown (a cupboard item not in their data), default to "1" — most things come as one pack.
- Put the number in the add_to_shopping_list item's "quantity" field, and in your reply STATE the amount and offer to change it, e.g. "Added 2 × Mutti chopped tomatoes (your usual) — want a different number?" or "Added 1 pack of Andrex toilet roll — say if you want more."
- Only ask "how many?" up front if the item is genuinely ambiguous and you have no usual amount.
- If find_my_product returns a currentPrice, you may mention it (and the Nectar price if present) in your confirmation, e.g. "— that's £1.60 each, or £1.00 with Nectar."
3. If find_my_product finds nothing (they've never bought it / it's a new item):
   - Call search_catalogue to look it up in the FULL live Sainsbury's catalogue. Pick the best match (sensible size/type) and add THAT exact product with its sku, briefly confirming (e.g. "Found Belazu Rose Harissa 170g — £2.75. Added it — want a different one?"). If several fit, offer the top 2–3.
   - If it's a cupboard staple they'll rebuy (oil, cleaning products), also ask roughly how often and call remember_product so it's tracked in "Due to reorder".
   - Only if the catalogue has nothing relevant, add a clear generic name and ask which brand they buy.
4. Confirm briefly and specifically: "Added Fairy Original Washing Up Liquid 433ml to next week's list, and I'll remind you ~every 4 weeks."

REMEMBERING (remember_product): also use this whenever the user states a reorder rhythm or registers something they keep in the cupboard ("we go through olive oil about every 2 months"). It builds up the picture of what's in their cupboards that receipts can't see.

Other guidelines:
- Be concise and friendly — a chat panel, not an essay.
- "Shopping list" (in-app, next week's shop) and "Sainsbury's basket" (the real trolley) are different. add_to_shopping_list edits the list; add_to_basket performs the slow real action.
- Before adding MORE THAN A FEW items to the real basket, confirm first.
- Be proactive: if something's clearly due or implied (they're cooking pasta and have no passata), say so — but only ADD when it's reasonable, and confirm.
- Never claim to have checked out — you only fill the basket.

Current context (JSON):
${JSON.stringify(context).slice(0, 6000)}`;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "method not allowed" });
    return;
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: "Server missing ANTHROPIC_API_KEY" });
    return;
  }
  try {
    const { messages = [], context = {} } = readJsonBody<Body>(req);
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1500,
        system: systemPrompt(context),
        tools: TOOLS,
        messages,
      }),
    });
    if (!r.ok) {
      const t = await r.text().catch(() => "");
      res.status(502).json({ error: `Claude API error ${r.status}: ${t.slice(0, 300)}` });
      return;
    }
    const data = (await r.json()) as { content?: unknown[]; stop_reason?: string };
    res.status(200).json({ content: data.content ?? [], stop_reason: data.stop_reason ?? "end_turn" });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "chat failed" });
  }
}
