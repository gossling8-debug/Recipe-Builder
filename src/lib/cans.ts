import type { Qty } from "./qty";
import { formatNumber } from "./quantity";
import { getUnits } from "./units";

/**
 * Canned food is bought in cans, but recipes and the pantry keep it by weight
 * ("4 (15 oz) cans" → 3¾ lb). This turns a weight back into cans: the size it was
 * bought in when known, else the usual US can size for that food.
 */
const G_PER_OZ = 28.3495;
/** "15 oz", "14.5 oz" (sizes are printed with decimals); in metric, "400 g" (to the nearest 5 g). */
const sizeText = (oz: number) => (getUnits() === "metric" ? `${Math.round((oz * G_PER_OZ) / 5) * 5} g` : `${Math.round(oz * 10) / 10} oz`);

/** The usual US can size (net oz). More specific names first. */
const COMMON: [RegExp, number][] = [
  [/\btomato paste\b/, 6],
  [/\bcrushed tomatoes\b/, 28],
  [/\btomato sauce\b/, 15],
  [/\btomato(es)?\b/, 14.5],
  [/\brefried beans\b/, 16],
  [/\bgreen beans\b/, 14.5],
  [/\b(black|kidney|pinto|cannellini|navy|great northern|white|butter|garbanzo|baked) beans\b|\bchick ?peas\b|\bgarbanzos?\b/, 15],
  [/\bcream of \w+( soup)?\b|\bcondensed soup\b/, 10.5],
  [/\bcoconut (milk|cream)\b/, 13.5],
  [/\bsweetened condensed milk\b/, 14],
  [/\bevaporated milk\b/, 12],
  [/\b(broth|stock)\b/, 14.5],
  [/\bcorn\b/, 15.25],
  [/\bpeas\b/, 15],
  [/\bpumpkin\b/, 15],
  [/\btuna\b/, 5],
  [/\b(green )?chiles\b|\bchilies\b/, 4],
  [/\benchilada sauce\b/, 10],
];

/** The usual can size (oz) for this food, or null if it isn't usually canned. */
export function commonCanOz(name: string): number | null {
  const n = name.toLowerCase();
  return COMMON.find(([re]) => re.test(n))?.[1] ?? null;
}

/** The can size in a purchase or recipe amount: "4 (15 oz) cans" → 15, "2 15-oz cans" → 15. Null if none. */
export function canSizeIn(amountText: string): number | null {
  const t = amountText.toLowerCase();
  const m = t.match(/\(\s*(\d+(?:\.\d+)?)\s*-?\s*(oz|ounces?|g|grams?)\b[^)]*\)\s*(cans?|tins?)\b/) ?? t.match(/\b(\d+(?:\.\d+)?)\s*-?\s*(oz|ounces?|g|grams?)\.?\s+(cans?|tins?)\b/);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2].startsWith("g") ? n / G_PER_OZ : n;
}

/**
 * "about 4 cans (15 oz)" for a weight of canned food, or null when the amount isn't a weight
 * or the can size isn't known. Rounded to the nearest half can.
 */
export function inCans(name: string, qty: Qty, canOz?: number | null): string | null {
  if (qty.kind !== "weight") return null;
  const oz = canOz ?? commonCanOz(name);
  if (!oz) return null;
  const cans = Math.round((qty.g / G_PER_OZ / oz) * 2) / 2;
  if (cans <= 0) return `less than 1 can (${sizeText(oz)})`;
  return `about ${formatNumber(cans)} ${cans > 1 ? "cans" : "can"} (${sizeText(oz)})`;
}
