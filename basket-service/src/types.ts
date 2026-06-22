/** A single item to find and add to the basket. Mirrors the mobile app's ShoppingItem. */
export interface ShoppingItem {
  name: string;
  category?: string;
  /** Product URL path (e.g. /gol-ui/product/...). If set, we add by URL directly
   *  (exact, no search) and fall back to a name search only if that fails. */
  url?: string;
  /** Desired count (pure integer like "2"). Non-numeric (e.g. "500g") → 1. */
  quantity?: string;
}

export interface Credentials {
  email: string;
  password: string;
}

/** Result of attempting to add one item. */
export interface ItemResult {
  item: string;
  matched: boolean;
  matchedTitle?: string;
  sainsburysProductUrl?: string;
  error?: string;
}

export type BasketBuildOutcome =
  | {
      status: "completed";
      results: ItemResult[];
      basketUrl: string;
    }
  | {
      status: "two_factor_required";
      message: string;
    }
  | {
      status: "login_failed";
      message: string;
    };
