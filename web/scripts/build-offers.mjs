#!/usr/bin/env node
/**
 * build-offers.mjs — turn the weekly Sainsbury's "on offer" spreadsheet that
 * Cowork drops in the pantry folder into public/data/offers.json, which the web
 * app matches against what the household usually buys.
 *
 * Usage:
 *   node scripts/build-offers.mjs <path-to-offers.csv|.xlsx>
 *   OFFERS_FILE=/path/to/file.csv node scripts/build-offers.mjs
 *   node scripts/build-offers.mjs            # picks the newest csv/xlsx in OFFERS_DIR
 *
 * Accepts flexible column names (case/space/underscore-insensitive). Recognised:
 *   name            (required)  product title
 *   sku | url | link            product URL path (/gol-ui/product/…)
 *   pack_size | size            e.g. "433ml"
 *   standard_price | was_price | rrp | price        full price
 *   offer_price | nectar_price | promo_price | now   the on-offer price
 *   price_per_unit
 *   offer_text | offer | promotion | save | deal      e.g. "½ Price", "Nectar Price"
 *   search_term | category | aisle                    used to bucket category
 *   collected | date | generated_at                   offer collection date
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, "../public/data/offers.json");
const OFFERS_DIR = process.env.OFFERS_DIR || path.resolve(__dirname, "../../pantry-pal-basket-service/seed/_offers");

// search_term / aisle keyword → our category buckets (matches things.json categories).
const CATEGORY_MAP = [
  [/toilet|kitchen roll|tissue|nappy|nappies|wipe|bin bag|refuse|foil|cling|washing up|laundry|detergent|fabric|softener|conditioner spray|bleach|cleaner|cleaning|surface|dishwasher|household|toiletr|shampoo|soap|toothpaste|deodorant/, "Household"],
  [/crisp|snack|chocolate|biscuit|sweet|nuts|popcorn/, "Snacks"],
  [/juice|squash|water|cola|pepsi|coke|tonic|drink|coffee|tea|beverage|soft drink|lemonade/, "Beverages"],
  [/ketchup|mayo|mayonnaise|sauce|dressing|mustard|condiment|houmous|hummus|dip|chutney|pickle/, "Condiments"],
  [/frozen|ice cream|peas frozen/, "Frozen"],
  [/pasta|rice|tin|tinned|tomato|bean|lentil|pulse|noodle|cereal|flour|sugar|oil|stock|pantry|cupboard|tortelloni|gnocchi|jar/, "Pantry"],
  [/spice|herb|seasoning|pepper|salt/, "Spices"],
  [/milk|cheese|yog|yoghurt|yogurt|butter|cream|egg|dairy/, "Dairy"],
  [/chicken|beef|pork|lamb|mince|sausage|bacon|meat/, "Meat"],
  [/fish|salmon|tuna|prawn|seafood|mackerel/, "Seafood"],
  [/bread|roll|bagel|bakery|cake|pastry/, "Bakery"],
  [/fruit|veg|salad|potato|onion|carrot|banana|apple|produce/, "Produce"],
];
function categoryFrom(term) {
  const s = (term || "").toLowerCase();
  for (const [re, cat] of CATEGORY_MAP) if (re.test(s)) return cat;
  return "Other";
}

function money(v) {
  if (v == null || v === "") return undefined;
  const s = String(v).trim();
  if (/^£/.test(s)) return s;
  const n = parseFloat(s.replace(/[^0-9.]/g, ""));
  return isNaN(n) ? undefined : `£${n.toFixed(2)}`;
}

// — minimal RFC-4180-ish CSV parser (handles quoted fields with commas/newlines) —
function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c === "\r") { /* skip */ }
    else field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const norm = (h) => h.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
function pick(obj, keys) { for (const k of keys) if (obj[k] != null && obj[k] !== "") return obj[k]; return undefined; }

async function readRows(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".csv") {
    const rows = parseCsv(fs.readFileSync(file, "utf8"));
    const header = rows[0].map(norm);
    return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])));
  }
  if (ext === ".xlsx" || ext === ".xls") {
    let XLSX;
    try { XLSX = (await import("xlsx")).default ?? (await import("xlsx")); }
    catch { throw new Error(`"${path.basename(file)}" is a spreadsheet but the 'xlsx' package isn't installed.\n   → Save it as CSV (File ▸ Save As ▸ CSV) and re-run, or run: npm i -D xlsx`); }
    const wb = XLSX.read(fs.readFileSync(file));
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const json = XLSX.utils.sheet_to_json(sheet, { defval: "" });
    return json.map((o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [norm(k), String(v).trim()])));
  }
  throw new Error(`Unsupported file type: ${ext}. Use .csv or .xlsx.`);
}

function resolveInput() {
  const arg = process.argv[2] || process.env.OFFERS_FILE;
  if (arg) {
    if (!fs.existsSync(arg)) throw new Error(`File not found: ${arg}`);
    return arg;
  }
  if (!fs.existsSync(OFFERS_DIR)) {
    throw new Error(`No file given and offers folder doesn't exist:\n   ${OFFERS_DIR}\nPass a path: node scripts/build-offers.mjs <file.csv>`);
  }
  const candidates = fs.readdirSync(OFFERS_DIR)
    .filter((f) => /\.(csv|xlsx|xls)$/i.test(f))
    .map((f) => ({ f, t: fs.statSync(path.join(OFFERS_DIR, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  if (candidates.length === 0) throw new Error(`No .csv/.xlsx files in ${OFFERS_DIR}`);
  return path.join(OFFERS_DIR, candidates[0].f);
}

async function main() {
  const file = resolveInput();
  console.log(`Reading offers from: ${file}`);
  const rows = await readRows(file);

  let generatedAt;
  const items = [];
  for (const r of rows) {
    const name = pick(r, ["name", "product", "title", "product_name", "description"]);
    if (!name) continue;
    const standardPrice = money(pick(r, ["standard_price", "was_price", "was", "rrp", "full_price", "price"]));
    const offerPrice = money(pick(r, ["offer_price", "nectar_price", "promo_price", "now", "now_price", "sale_price"]));
    const nectarPrice = money(pick(r, ["nectar_price"]));
    const offerText = pick(r, ["offer_text", "offer", "promotion", "promo", "save", "deal", "saving"]);
    const term = pick(r, ["search_term", "category", "aisle", "department"]);
    generatedAt = generatedAt || pick(r, ["collected", "date", "generated_at", "collected_on"]);

    // Treat as an offer if there's a promo label, OR a genuine price drop, OR the
    // file is an offers-only export (no standard price to compare against).
    const std = standardPrice ? parseFloat(standardPrice.replace(/[^0-9.]/g, "")) : null;
    const now = offerPrice ? parseFloat(offerPrice.replace(/[^0-9.]/g, "")) : null;
    const isOffer = !!offerText || (std != null && now != null && now < std) || (std == null && now != null);
    if (!isOffer) continue;

    items.push({
      name,
      sku: pick(r, ["sku", "url", "link", "product_url"]) || undefined,
      size: pick(r, ["pack_size", "size", "unit"]) || undefined,
      category: categoryFrom(term || name),
      standardPrice,
      offerPrice: offerPrice || nectarPrice,
      nectarPrice: nectarPrice || undefined,
      pricePerUnit: pick(r, ["price_per_unit", "unit_price"]) || undefined,
      offerText: offerText || undefined,
    });
  }

  // Normalise the collected date to ISO if it parses; else leave as-is/today.
  let iso = generatedAt;
  if (generatedAt) { const d = new Date(generatedAt); if (!isNaN(d.getTime())) iso = d.toISOString().slice(0, 10); }
  const out = { generatedAt: iso || new Date().toISOString().slice(0, 10), items };

  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(`✓ Wrote ${items.length} offers → ${path.relative(process.cwd(), OUT)}`);
  console.log(`  Next: build & deploy the web app to publish them (npm run build && vercel --prod).`);
}

main().catch((e) => { console.error(`✗ ${e.message}`); process.exit(1); });
