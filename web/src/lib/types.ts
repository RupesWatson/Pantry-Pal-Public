export type Ingredient = { name: string; category: string };

export type RecipeIngredient = { name: string; quantity: string; have: boolean };

export type Recipe = {
  id: string;
  title: string;
  description: string;
  cuisine: string;
  difficulty: string;
  cookTimeMinutes: number;
  servings: number;
  ingredients: RecipeIngredient[];
  steps: string[];
  missingIngredients: string[];
};

/** The simple vegetarian option alongside the meat main. */
export type VegOption = {
  title: string;
  description: string;
  ingredients: RecipeIngredient[];
};

export type WeekdayKey = "Mon" | "Tue" | "Wed" | "Thu" | "Fri";
export type PlanDay = { day: WeekdayKey; recipe: Recipe; vegOption?: VegOption | null };

/** Why an item is on the weekly shop. */
export type ShoppingSource = "meal" | "due" | "staple" | "manual" | "offer";

export type ShoppingItem = {
  name: string;
  quantity?: string;
  category: string;
  recipes: string[];
  checked: boolean;
  source?: ShoppingSource;
  reason?: string; // e.g. "due · every 2w · last 3w ago"
  sku?: string; // product URL path — enables exact add-to-basket by URL
};

export type BasketItemResult = {
  item: string;
  matched: boolean;
  matchedTitle?: string;
  sainsburysProductUrl?: string;
  error?: string;
};

export type BasketBuildResponse =
  | {
      ok: true;
      summary: { total: number; matched: number; failed: number };
      results: BasketItemResult[];
      basketUrl: string;
    }
  | { ok: false; needsTwoFactor: true; message: string }
  | { ok: false; error: string };

/** An item we have pushed to the live Sainsbury's basket this session. */
export type WorkingBasketItem = {
  name: string;
  matchedTitle?: string;
  url?: string;
  status: "added" | "failed";
  error?: string;
};

/** A line scraped from the real Sainsbury's trolley. */
export type LiveBasketLine = {
  title: string;
  quantity?: string;
  price?: string;
  url?: string;
};

export type LiveBasket = {
  items: LiveBasketLine[];
  total?: string;
  count: number;
  url: string;
};

export type SessionStatus = {
  loggedIn: boolean;
  busy: boolean;
  lastUsedAt: number | null;
  idleMs: number | null;
};

/** An item extracted from a receipt by Claude. */
export type ParsedReceiptItem = {
  name: string;
  category?: string;
  quantity?: string;
  price?: string;
};

/** A saved "usual" from the main PC's order history. */
export type Usual = {
  name: string;
  category: string;
  quantity?: string;
  lastPrice?: string;
  timesBought: number;
  lastSeen: number;
  /** ISO date last bought, if known (from receipt history). */
  lastBought?: string;
  /** Typical reorder gap in days, if the history showed a rhythm. */
  intervalDays?: number | null;
};

/** Live catalogue fields (matched from Cowork's Sainsbury's price data). */
export type CatalogueInfo = {
  sku?: string;          // product URL path, e.g. /gol-ui/product/...
  currentPrice?: string; // current standard price, e.g. "£2.70"
  nectarPrice?: string;  // Nectar price, e.g. "£2.50"
  pricePerUnit?: string; // e.g. "£6.75 / kg"
};

/** A specific Sainsbury's product variant under a Thing. */
export type ThingVariant = {
  name: string;
  size?: string;
  lastPrice?: string;
  timesBought: number;
  firstBought?: string;
  lastBought?: string;
} & CatalogueInfo;

/**
 * A "thing" the household reorders — clusters product variants under a single
 * concept (Toilet roll, Milk, Tomatoes…) with cadence computed across them.
 */
export type Thing = {
  id: string;
  thing: string;
  category: string;
  /** staple = ~every shop, periodic = predictable but slower, occasional = irregular. */
  behaviour: "staple" | "periodic" | "occasional";
  timesBought: number;
  intervalDays: number | null;
  /** The usual amount bought per order (mode of counts; "1" for single/loose). */
  typicalQty?: string;
  confidence: number; // 0–1
  firstBought?: string;
  lastBought?: string;
  preferred?: ({ name: string; size?: string; lastPrice?: string } & CatalogueInfo) | null;
  variants: ThingVariant[];
  /** True if the user registered this themselves (cupboard staple not in receipts). */
  manual?: boolean;
};

/** A single product on offer this week (from the weekly Sainsbury's offers file). */
export type OfferItem = {
  name: string;
  sku?: string;          // product URL path — enables exact add-to-basket
  size?: string;
  category?: string;     // best-guess category (search term mapped); thing match overrides
  standardPrice?: string; // e.g. "£2.00"
  offerPrice?: string;    // the on-offer price (incl. any Nectar price), e.g. "£1.00"
  nectarPrice?: string;
  pricePerUnit?: string;
  offerText?: string;     // "½ Price", "Was £2.00", "Nectar Price", "2 for £3"
};

/** The weekly offers feed (regenerated from the spreadsheet Cowork drops each Monday). */
export type OffersSeed = {
  generatedAt?: string;  // ISO date the offers were collected
  items: OfferItem[];
};

/** What the assistant provides to register/remember a cupboard item. */
export type ManualThingSpec = {
  thing: string;
  product?: string;
  category?: string;
  intervalDays?: number;
  lastBought?: string; // ISO date
};

export type ThingsSeed = {
  source: string;
  receiptsImported?: number;
  ordersImported?: number;
  dateRange: { from: string; to: string };
  shopCadenceDays: number;
  count: number;
  things: Thing[];
};

/** Anthropic-format message used by the agentic assistant loop. */
export type ChatMessage = {
  role: "user" | "assistant";
  content: unknown; // string | content blocks
};

/** A line shown in the assistant transcript. */
export type Transcript =
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string }
  | { kind: "tool"; tool: string; summary: string; status: "running" | "done" | "error" };
