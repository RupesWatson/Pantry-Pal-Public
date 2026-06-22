// Shared Claude helper for the serverless functions. Underscore-prefixed dir,
// so Vercel does NOT treat it as a route. The ANTHROPIC_API_KEY lives only on
// the server — it is never sent to the browser.

export const CATEGORIES =
  "Produce, Dairy, Meat, Seafood, Bakery, Pantry, Condiments, Spices, Beverages, Frozen, Snacks, Other";

const DEFAULT_MODEL = "claude-sonnet-4-6";

export type ClaudeTextBlock = { type: "text"; text: string };
export type ClaudeImageBlock = {
  type: "image";
  source: { type: "base64"; media_type: string; data: string };
};
export type ClaudeDocumentBlock = {
  type: "document";
  source: { type: "base64"; media_type: "application/pdf"; data: string };
};
export type ClaudeContentBlock = ClaudeTextBlock | ClaudeImageBlock | ClaudeDocumentBlock;

function getConfig(): { apiKey: string; model: string } {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const model = process.env.ANTHROPIC_MODEL ?? DEFAULT_MODEL;
  if (!apiKey) {
    throw new Error("Server missing ANTHROPIC_API_KEY. Set it in the Vercel project env.");
  }
  return { apiKey, model };
}

export async function callClaude(opts: {
  system?: string;
  content: ClaudeContentBlock[];
  maxTokens?: number;
}): Promise<string> {
  const { apiKey, model } = getConfig();
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: opts.maxTokens ?? 4096,
      system: opts.system,
      messages: [{ role: "user", content: opts.content }],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Claude API error ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
  return (
    data.content?.filter((b) => b.type === "text").map((b) => b.text ?? "").join("") ?? ""
  );
}

/** Split a `data:` URL into Claude's media_type + base64 data. */
export function parseDataUrl(dataUrl: string): { mimeType: string; data: string } {
  const match = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl);
  if (match) return { mimeType: match[1]!, data: match[2]! };
  return { mimeType: "image/jpeg", data: dataUrl };
}

function tryJson(s: string): unknown | undefined {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

/** Best-effort JSON extraction from a Claude text response. */
export function extractJson(raw: string): unknown {
  const trimmed = raw.trim();
  const direct = tryJson(trimmed);
  if (direct !== undefined) return direct;
  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(trimmed);
  if (fence) {
    const inner = tryJson(fence[1]!.trim());
    if (inner !== undefined) return inner;
  }
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start !== -1 && end > start) {
    const slice = tryJson(trimmed.slice(start, end + 1));
    if (slice !== undefined) return slice;
  }
  throw new Error("Claude response was not valid JSON");
}

export function randomId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

/** Tiny shared CORS/JSON helpers so each handler stays short. */
export function readJsonBody<T>(req: { body?: unknown }): T {
  if (req.body && typeof req.body === "object") return req.body as T;
  if (typeof req.body === "string") return JSON.parse(req.body) as T;
  throw new Error("Expected a JSON request body");
}
