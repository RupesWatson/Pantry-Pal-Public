import type { VercelRequest, VercelResponse } from "@vercel/node";

import {
  CATEGORIES,
  callClaude,
  extractJson,
  parseDataUrl,
  readJsonBody,
  type ClaudeContentBlock,
} from "./_lib/anthropic.js";

type Body = { images?: string[] };

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "method not allowed" });
    return;
  }
  try {
    const { images } = readJsonBody<Body>(req);
    if (!Array.isArray(images) || images.length === 0) {
      res.status(200).json({ ingredients: [] });
      return;
    }
    if (images.length > 8) {
      res.status(400).json({ error: "too many images (max 8)" });
      return;
    }

    const imageBlocks: ClaudeContentBlock[] = images.map((img) => {
      const { mimeType, data } = parseDataUrl(img);
      return { type: "image", source: { type: "base64", media_type: mimeType, data } };
    });

    const prompt = `You are a kitchen inventory assistant. Look carefully at these photos of a fridge and/or pantry. Identify every distinct food ingredient or grocery item you can clearly see. Be specific (e.g. "cheddar cheese" not just "cheese", "red bell pepper" not just "pepper") but do not invent items you cannot see. Merge duplicates across photos into a single entry.

For each item, assign a category from this exact list: ${CATEGORIES}.

Respond ONLY with JSON matching this shape, with no commentary or markdown fences:
{"ingredients":[{"name":"string","category":"string"}]}`;

    const text = await callClaude({
      content: [...imageBlocks, { type: "text", text: prompt }],
      maxTokens: 4096,
    });

    const json = extractJson(text) as { ingredients?: unknown };
    res.status(200).json({ ingredients: Array.isArray(json.ingredients) ? json.ingredients : [] });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "analyze failed" });
  }
}
