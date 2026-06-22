import type { VercelRequest, VercelResponse } from "@vercel/node";

import {
  CATEGORIES,
  callClaude,
  extractJson,
  parseDataUrl,
  readJsonBody,
  type ClaudeContentBlock,
} from "./_lib/anthropic.js";

// `files` is an array of data URLs — images (image/*) or PDFs (application/pdf).
type Body = { files?: string[] };

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "method not allowed" });
    return;
  }
  try {
    const { files } = readJsonBody<Body>(req);
    if (!Array.isArray(files) || files.length === 0) {
      res.status(400).json({ error: "no files provided" });
      return;
    }
    if (files.length > 6) {
      res.status(400).json({ error: "too many files (max 6)" });
      return;
    }

    const blocks: ClaudeContentBlock[] = files.map((f) => {
      const { mimeType, data } = parseDataUrl(f);
      if (mimeType === "application/pdf") {
        return { type: "document", source: { type: "base64", media_type: "application/pdf", data } };
      }
      return { type: "image", source: { type: "base64", media_type: mimeType, data } };
    });

    const prompt = `These are Sainsbury's grocery receipts / order confirmations. Extract every distinct product the customer bought.

Rules:
- One entry per product line. Keep the product name as printed but tidy (e.g. "Sainsbury's British Whole Milk 2.27L").
- Include "quantity" if a count or size is shown, and "price" (the line price, with the £ sign) if shown.
- IGNORE non-products: delivery/carrier-bag charges, vouchers, Nectar points, totals, subtotals, savings, store address, dates.
- Assign each item a category from this exact list: ${CATEGORIES}.
- If multiple receipts are included, merge identical products into one entry.

Respond ONLY with JSON in this shape, no commentary or markdown fences:
{"items":[{"name":"string","category":"string","quantity":"string","price":"string"}]}`;

    const text = await callClaude({
      content: [...blocks, { type: "text", text: prompt }],
      maxTokens: 8192,
    });

    const json = extractJson(text) as { items?: unknown };
    res.status(200).json({ items: Array.isArray(json.items) ? json.items : [] });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "receipt parse failed" });
  }
}
