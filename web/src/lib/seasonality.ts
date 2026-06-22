// UK seasonal produce, month-indexed (0 = Jan). Ported from the mobile app.
const SEASONAL_BY_MONTH: string[][] = [
  ["leeks", "parsnips", "swede", "kale", "Brussels sprouts", "cauliflower", "blood oranges", "rhubarb (forced)"],
  ["leeks", "purple sprouting broccoli", "kale", "cauliflower", "blood oranges", "rhubarb (forced)"],
  ["purple sprouting broccoli", "spring greens", "leeks", "wild garlic", "rhubarb"],
  ["asparagus", "wild garlic", "Jersey Royal potatoes", "spring onions", "radishes", "rhubarb"],
  ["asparagus", "Jersey Royal potatoes", "broad beans", "watercress", "rhubarb", "strawberries"],
  ["asparagus", "broad beans", "peas", "strawberries", "cherries", "courgettes", "new potatoes"],
  ["peas", "broad beans", "courgettes", "tomatoes", "strawberries", "raspberries", "cherries", "lettuce"],
  ["sweetcorn", "tomatoes", "courgettes", "runner beans", "plums", "raspberries", "blackberries"],
  ["sweetcorn", "blackberries", "apples", "pears", "plums", "wild mushrooms", "squash", "kale"],
  ["apples", "pears", "pumpkin", "butternut squash", "wild mushrooms", "kale", "leeks", "beetroot"],
  ["pumpkin", "butternut squash", "leeks", "Brussels sprouts", "parsnips", "swede", "celeriac", "cranberries"],
  ["Brussels sprouts", "parsnips", "red cabbage", "leeks", "swede", "cranberries", "chestnuts", "clementines"],
];

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function currentMonthName(): string {
  return MONTH_NAMES[new Date().getMonth()]!;
}

export function seasonalProduceNow(): string[] {
  return SEASONAL_BY_MONTH[new Date().getMonth()]!;
}

export type SuggestionChip = { label: string; prompt: string };

export function getSuggestionChips(): SuggestionChip[] {
  const seasonal = seasonalProduceNow();
  const headline = seasonal[0];
  const month = currentMonthName();
  return [
    { label: `Seasonal: ${headline}`, prompt: `Lean into UK ${month} produce — especially ${seasonal.slice(0, 4).join(", ")}. Make at least three meals showcase one of these.` },
    { label: "Protein-rich", prompt: "High-protein meals (at least 30g protein per serving). Mix of chicken, fish, tofu, eggs, lentils, and beans across the week." },
    { label: "Quick weeknights", prompt: "All recipes under 30 minutes active cooking time. Minimal washing up. Sheet-pan or one-pot friendly." },
    { label: "Veggie week", prompt: "Fully vegetarian week. Vary the protein sources (pulses, paneer, tofu, eggs, halloumi). No meat or fish." },
    { label: "Budget-friendly", prompt: "Keep ingredient cost low. Lean on pulses, eggs, root veg, frozen veg, and pasta/rice. Avoid premium cuts of meat or out-of-season specialty produce." },
    { label: "Comfort food", prompt: "Cosy, warming meals — stews, bakes, soups, traybakes. Higher carb is fine. Leftover-friendly." },
    { label: "Mediterranean", prompt: "Mediterranean-leaning week — olive oil, herbs, fish, legumes, fresh veg. Mix Italian, Greek, Spanish, and Levantine inspiration." },
    { label: "Lower-carb", prompt: "Keep starches modest (under ~40g carbs per serving). More veg, more protein, fewer pasta/rice/bread mains." },
  ];
}
