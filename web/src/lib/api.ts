import type {
  BasketBuildResponse,
  ChatMessage,
  Ingredient,
  LiveBasket,
  OffersSeed,
  ParsedReceiptItem,
  PlanDay,
  SessionStatus,
  ShoppingItem,
  ThingsSeed,
  Usual,
} from "./types";

export const SAINSBURYS_BASKET_URL = "https://www.sainsburys.co.uk/gol-ui/trolley";

async function postJson<T>(url: string, body: unknown, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as T | { error?: string } | null;
  if (!res.ok) {
    const msg = data && typeof data === "object" && "error" in data ? data.error : `HTTP ${res.status}`;
    throw new Error(String(msg ?? `HTTP ${res.status}`));
  }
  if (data === null) throw new Error("Empty response from server");
  return data as T;
}

/**
 * Read an image File, downscale it (longest edge ≤ maxEdge) and re-encode as a
 * JPEG data URL. Keeps payloads small so several photos fit under the
 * serverless body limit, and speeds up Claude vision.
 */
export function fileToDownscaledDataUrl(file: File, maxEdge = 1280, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas not supported"));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that image"));
    };
    img.src = url;
  });
}

export async function analyzePantry(images: string[]): Promise<Ingredient[]> {
  const { ingredients } = await postJson<{ ingredients: Ingredient[] }>("/api/analyze-pantry", { images });
  return ingredients ?? [];
}

export async function generatePlan(input: {
  pantry: string[];
  brief: string;
  monthHint?: string;
  seasonalProduce?: string[];
  servings?: number;
  household?: string;
  usuals?: string[];
}): Promise<PlanDay[]> {
  const { days } = await postJson<{ days: PlanDay[] }>("/api/generate-plan", input);
  return days ?? [];
}

export async function buildShoppingList(input: {
  recipes: { title: string; ingredients: string[] }[];
  pantry: string[];
}): Promise<Omit<ShoppingItem, "checked">[]> {
  const { items } = await postJson<{ items: Omit<ShoppingItem, "checked">[] }>(
    "/api/build-shopping-list",
    input
  );
  return items ?? [];
}

function getBasketConfig(): { url: string; apiKey?: string } {
  const url = import.meta.env.VITE_BASKET_API_URL as string | undefined;
  const apiKey = import.meta.env.VITE_BASKET_API_KEY as string | undefined;
  if (!url) {
    throw new Error(
      "The Sainsbury's basket backend isn't configured. Set VITE_BASKET_API_URL to your deployed service URL."
    );
  }
  return { url: url.replace(/\/$/, ""), apiKey: apiKey || undefined };
}

async function basketFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { url, apiKey } = getBasketConfig();
  const res = await fetch(`${url}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(apiKey ? { "x-api-key": apiKey } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => null)) as T | null;
  if (!data) throw new Error(`Basket service returned a non-JSON response (HTTP ${res.status}).`);
  return data;
}

/**
 * Calls the Playwright basket service DIRECTLY (not via a serverless function)
 * because a build can run for minutes — longer than a serverless function may
 * stay alive. The service must allow this origin via CORS.
 */
export function buildSainsburysBasket(
  items: { name: string; category?: string }[]
): Promise<BasketBuildResponse> {
  return basketFetch<BasketBuildResponse>("/basket/build", {
    method: "POST",
    body: JSON.stringify({ items }),
  });
}

/** Incrementally add items to the live basket using the warm session.
 *  Pass `url` (product path) for an exact add-by-URL, and `quantity` for count. */
export function addToBasket(
  items: { name: string; category?: string; url?: string; quantity?: string }[]
): Promise<BasketBuildResponse> {
  return basketFetch<BasketBuildResponse>("/basket/add", {
    method: "POST",
    body: JSON.stringify({ items }),
  });
}

/** Read the live Sainsbury's trolley. */
export function getLiveBasket(): Promise<
  { ok: true; basket: LiveBasket } | { ok: false; needsTwoFactor?: true; message?: string; error?: string }
> {
  return basketFetch("/basket", { method: "GET" });
}

/** Cheap session status (does not log in). */
export async function getSessionStatus(): Promise<SessionStatus | null> {
  try {
    const r = await basketFetch<{ ok: boolean; status: SessionStatus }>("/session/status", { method: "GET" });
    return r.ok ? r.status : null;
  } catch {
    return null;
  }
}

// ── Things (clustered product cadence) ───────────────────────────────────────

/** Load the static things seed (CDN-cached). Falls back to an empty list. */
export async function loadThings(): Promise<ThingsSeed | null> {
  try {
    const res = await fetch("/data/things.json", { cache: "default" });
    if (!res.ok) return null;
    return (await res.json()) as ThingsSeed;
  } catch {
    return null;
  }
}

// ── Purchase frequency (for the hover sparkline) ─────────────────────────────

export type FreqData = { from: string; to: string; months: string[]; things: Record<string, number[]> };

/** Per-thing monthly buy counts, derived from receipts (CDN-cached, ~8KB). */
export async function loadFrequency(): Promise<FreqData | null> {
  try {
    const res = await fetch("/data/frequency.json", { cache: "default" });
    if (!res.ok) return null;
    const d = (await res.json()) as FreqData;
    return Array.isArray(d?.months) && d?.things ? d : null;
  } catch {
    return null;
  }
}

// ── Weekly offers ────────────────────────────────────────────────────────────

/**
 * Load this week's Sainsbury's offers. Tries the live basket service first (the
 * main PC reads the spreadsheet Cowork drops each Monday), then falls back to the
 * static CDN-cached file regenerated by scripts/build-offers.mjs. Always resolves.
 */
export async function loadOffers(): Promise<OffersSeed> {
  // 1. Live (main PC) — freshest if the PC is on.
  try {
    const r = await basketFetch<{ ok: boolean; offers?: OffersSeed }>("/offers", { method: "GET" });
    if (r.ok && r.offers && Array.isArray(r.offers.items)) return r.offers;
  } catch { /* PC off / not yet deployed — fall through */ }

  // 2. Static baseline (committed; regenerated weekly from the spreadsheet).
  try {
    const res = await fetch("/data/offers.json", { cache: "default" });
    if (res.ok) {
      const seed = (await res.json()) as OffersSeed;
      if (Array.isArray(seed?.items)) return seed;
    }
  } catch { /* CDN unreachable */ }

  return { items: [] };
}

// ── Agentic assistant ────────────────────────────────────────────────────────
export type ChatTurnResult = { content: unknown[]; stop_reason: string };

/** One Claude turn for the agentic assistant (tool definitions live server-side). */
export async function chatTurn(
  messages: ChatMessage[],
  context: Record<string, unknown>
): Promise<ChatTurnResult> {
  return postJson<ChatTurnResult>("/api/chat", { messages, context });
}

// ── Receipts & "usuals" (order history) ──────────────────────────────────────

/** Read any file (PDF, image) as a base64 data URL. */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Could not read that file"));
    reader.readAsDataURL(file);
  });
}

/** Send receipt images/PDFs to Claude for line-item extraction (via Vercel). */
export async function parseReceipt(files: string[]): Promise<ParsedReceiptItem[]> {
  const { items } = await postJson<{ items: ParsedReceiptItem[] }>("/api/parse-receipt", { files });
  return items ?? [];
}

// Local browser cache of the most recent live usuals — used when the main PC
// is unreachable, so the user's own device keeps showing what was last synced.
const USUALS_CACHE_KEY = "pp_usuals_cache_v2";

function cacheUsuals(usuals: Usual[]): void {
  try { localStorage.setItem(USUALS_CACHE_KEY, JSON.stringify({ ts: Date.now(), usuals })); } catch { /* full / private mode */ }
}

export type UsualsSource = "live" | "cache" | "seed" | "empty";

/**
 * Three-layer read so usuals are available regardless of main PC state:
 *  1. Live — basket service on the main PC (freshest; includes anything added).
 *  2. Cache — the last live response stored in this browser's localStorage.
 *  3. Seed — the committed baseline served by /api/usuals (works from any device).
 */
export async function getUsuals(): Promise<{ usuals: Usual[]; source: UsualsSource; cachedAt?: number }> {
  // 1. Live (main PC)
  try {
    const r = await basketFetch<{ ok: boolean; usuals?: Usual[] }>("/orders", { method: "GET" });
    if (r.ok && Array.isArray(r.usuals)) {
      cacheUsuals(r.usuals);
      return { usuals: r.usuals, source: "live" };
    }
  } catch { /* PC off / CORS — fall through */ }

  // 2. Local cache
  try {
    const raw = localStorage.getItem(USUALS_CACHE_KEY);
    if (raw) {
      const c = JSON.parse(raw) as { ts: number; usuals: Usual[] };
      if (Array.isArray(c?.usuals) && c.usuals.length > 0) {
        return { usuals: c.usuals, source: "cache", cachedAt: c.ts };
      }
    }
  } catch { /* corrupt cache */ }

  // 3. Static baseline seed (served as a CDN-cached file — no serverless cold start)
  try {
    const res = await fetch("/data/usuals.json", { cache: "default" });
    if (res.ok) {
      const seed = (await res.json()) as { items?: Array<{ name: string; category?: string; size?: string; lastPrice?: string; timesBought?: number; lastBought?: string; intervalDays?: number | null }> };
      const usuals: Usual[] = (seed.items ?? []).map((i) => ({
        name: i.name,
        category: i.category || "Other",
        quantity: i.size || undefined,
        lastPrice: i.lastPrice || undefined,
        timesBought: i.timesBought ?? 1,
        lastSeen: 0,
        lastBought: i.lastBought || undefined,
        intervalDays: i.intervalDays ?? null,
      }));
      if (usuals.length > 0) return { usuals, source: "seed" };
    }
  } catch { /* CDN unreachable — fall through */ }

  return { usuals: [], source: "empty" };
}

/** Merge parsed receipt items into the order history on the main PC. */
export async function saveToOrders(items: ParsedReceiptItem[]): Promise<Usual[]> {
  const r = await basketFetch<{ ok: boolean; usuals: Usual[] }>("/orders", {
    method: "POST",
    body: JSON.stringify({ items }),
  });
  if (r.usuals) cacheUsuals(r.usuals);
  return r.usuals ?? [];
}

/** Remove one usual by name. */
export async function removeUsual(name: string): Promise<Usual[]> {
  const r = await basketFetch<{ ok: boolean; usuals: Usual[] }>("/orders", {
    method: "DELETE",
    body: JSON.stringify({ name }),
  });
  if (r.usuals) cacheUsuals(r.usuals);
  return r.usuals ?? [];
}
