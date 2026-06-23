export const CATEGORY_ICON: Record<string, string> = {
  Produce: "🥦", Dairy: "🧀", Meat: "🍗", Seafood: "🐟", Bakery: "🍞",
  Pantry: "🥫", Beverages: "🥤", Condiments: "🫙", Snacks: "🍿", Frozen: "🧊",
  Household: "🧴", Spices: "🧂", Other: "📦",
};
export const catIcon = (c: string) => CATEGORY_ICON[c] ?? "📦";

/** Count items by category and return [category, count] sorted most-first. */
export function categoryCounts<T>(items: T[], getCat: (t: T) => string): [string, number][] {
  const counts = new Map<string, number>();
  for (const it of items) {
    const c = getCat(it) || "Other";
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

/** A row of category filter chips. `value` is the selected category (null = All). */
export function CategoryFilter({
  categories, value, onChange,
}: {
  categories: [string, number][];
  value: string | null;
  onChange: (c: string | null) => void;
}) {
  if (categories.length <= 1) return null;
  return (
    <div className="catFilter">
      <button className={`catChip${value === null ? " on" : ""}`} onClick={() => onChange(null)}>All</button>
      {categories.map(([cat, n]) => (
        <button
          key={cat}
          className={`catChip${value === cat ? " on" : ""}`}
          onClick={() => onChange(value === cat ? null : cat)}
        >
          {catIcon(cat)} {cat} <span className="catChipN">{n}</span>
        </button>
      ))}
    </div>
  );
}
