import { config } from "../config.js";
import { log } from "../logger.js";

/**
 * Ask Claude which candidate product title best matches the desired item.
 * Returns a zero-based index into `candidates`, or null to defer to the
 * caller's default (first result). Never throws — any failure falls back.
 *
 * Only invoked when the top result is ambiguous, so the cost stays small.
 */
export async function pickBestMatch(
  desiredItem: string,
  candidates: string[]
): Promise<number | null> {
  if (!config.anthropic.apiKey) return null;
  if (candidates.length <= 1) return candidates.length === 1 ? 0 : null;

  const list = candidates.map((c, i) => `${i}: ${c}`).join("\n");
  const prompt = `A shopper wants to buy: "${desiredItem}".
Here are candidate product titles from a supermarket search:
${list}

Which single candidate is the best match for what the shopper wants? Consider
brand-neutral relevance and avoid accessories or unrelated items. Respond with
ONLY the integer index of the best candidate, nothing else. If none are a
reasonable match, respond with -1.`;

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": config.anthropic.apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: config.anthropic.model,
        max_tokens: 16,
        messages: [{ role: "user", content: [{ type: "text", text: prompt }] }],
      }),
    });
    if (!res.ok) {
      log.warn(`Claude tie-breaker HTTP ${res.status}; falling back to first result`);
      return null;
    }
    const data = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
    const text =
      data.content?.filter((b) => b.type === "text").map((b) => b.text ?? "").join("") ?? "";
    const m = /-?\d+/.exec(text.trim());
    if (!m) return null;
    const idx = Number(m[0]);
    if (idx === -1) return -1;
    if (idx < 0 || idx >= candidates.length) return null;
    return idx;
  } catch (err) {
    log.warn("Claude tie-breaker errored; falling back to first result", err);
    return null;
  }
}
