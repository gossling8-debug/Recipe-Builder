import { add, compare, formatQty, isEmpty, parseQty, subtract, type Qty } from "./qty";
import { scaleAmount } from "./quantity";
import { ingredientName, isTapWater, nameKey } from "./shopping";
import { estimateUseBy, freshness, guessStorage, useByFor, type StorageKind } from "./shelfLife";
import type { ScannedRecipe } from "./schema";
import { canSizeIn, inCans } from "./cans";
import { forgetRescued, forgetRescuedAt, noteRescued, type Rescued } from "./rescued";

/**
 * The pantry: roughly how much of each ingredient should be on hand.
 * Purchases (ticking items on the shopping list) add to it; making a recipe
 * subtracts what it used. Amounts are estimates — the cook can correct them.
 */
export interface PantryItem {
  key: string; // nameKey(name), shared with the shopping list
  name: string;
  qty: Qty | null; // null = "have some, amount unknown"
  boughtAt?: number;
  updatedAt: number;
  /** Use-by time (ms). Estimated from typical shelf life unless the cook set it. */
  useBy?: number;
  useByEstimated?: boolean;
  /** The cook chose "No date" — don't estimate one again. */
  noUseBy?: boolean;
  /** How much was bought last time (to tell when an "always keep" staple is running low). */
  lastBought?: Qty;
  /** Fresh, frozen, canned or dry — sets how long it's estimated to last. */
  storage?: StorageKind;
  /** The can size it was bought in (net oz), from "4 (15 oz) cans": to show the amount in cans. */
  canOz?: number;
}

export type Pantry = Record<string, PantryItem>;

const KEY = "recipe-builder.pantry";
let memory: Pantry = {};

/** Water picked up before it was left off the list doesn't belong in the pantry. */
function withoutTapWater(p: Pantry): Pantry {
  if (!Object.values(p).some((it) => isTapWater(it.name))) return p;
  const out = Object.fromEntries(Object.entries(p).filter(([, it]) => !isTapWater(it.name)));
  savePantry(out);
  return out;
}

export function loadPantry(): Pantry {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) memory = withoutTapWater(JSON.parse(raw) as Pantry);
  } catch {
    /* blocked */
  }
  return fillDates(rekey(memory));
}

/**
 * Perishables saved without a date (e.g. bought before use-by dates existed)
 * get an estimate from when they were bought — the cook never has to say what's
 * perishable. Items the cook set to "No date" are left alone.
 * An estimated date that no longer applies (salt and pepper once taken for a fresh
 * pepper) is removed. A date the cook set is never touched.
 */
function fillDates(p: Pantry): Pantry {
  let changed = false;
  const out: Pantry = {};
  for (const [k, it] of Object.entries(p)) {
    if (it.useBy !== undefined && it.useByEstimated && it.storage !== "frozen" && estimateUseBy(it.name) === null) {
      // Estimated as "Fresh" too, then: it's dry.
      out[k] = { ...it, useBy: undefined, useByEstimated: false, storage: it.storage === "fresh" ? "dry" : it.storage };
      changed = true;
      continue;
    }
    if (it.useBy === undefined && !it.noUseBy) {
      const est = it.storage ? useByFor(it.name, it.storage, it.boughtAt ?? it.updatedAt) : estimateUseBy(it.name, it.boughtAt ?? it.updatedAt);
      if (est !== null) {
        out[k] = { ...it, useBy: est, useByEstimated: true };
        changed = true;
        continue;
      }
    }
    out[k] = it;
  }
  if (!changed) return p;
  savePantry(out);
  return out;
}

/**
 * Items saved under an older matching rule are moved to the current key, and
 * merged if two now mean the same thing ("all-purpose flour" + "flour").
 */
function rekey(p: Pantry): Pantry {
  if (Object.values(p).every((it) => it.key === nameKey(it.name))) return p;
  const out: Pantry = {};
  for (const it of Object.values(p)) {
    const key = nameKey(it.name);
    const prev = out[key];
    if (!prev) out[key] = { ...it, key };
    else {
      const merged = prev.qty && it.qty ? add(prev.qty, it.qty, it.name) : null;
      const useBy = Math.min(prev.useBy ?? Infinity, it.useBy ?? Infinity);
      out[key] = merged
        ? {
            ...prev,
            qty: merged,
            boughtAt: Math.max(prev.boughtAt ?? 0, it.boughtAt ?? 0) || undefined,
            updatedAt: Date.now(),
            useBy: Number.isFinite(useBy) ? useBy : undefined,
          }
        : it.updatedAt > prev.updatedAt
          ? { ...it, key }
          : prev;
    }
  }
  savePantry(out);
  return out;
}

export function savePantry(p: Pantry): void {
  memory = p;
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* session only */
  }
}

/** Sets one item (or removes it with null). Returns the previous value, for undo. */
export function setItem(key: string, item: PantryItem | null): PantryItem | null {
  const p = { ...loadPantry() };
  const before = p[key] ?? null;
  if (item) p[key] = item;
  else delete p[key];
  savePantry(p);
  return before;
}

/**
 * The can size to remember after a purchase: this purchase's, unless what's already there came
 * in another size (or by weight), when the count in cans would be wrong. Nothing bought by
 * amount (a correction): unchanged.
 */
function canOzAfter(prev: PantryItem | undefined, bought: Qty | null, size: number | null): number | undefined {
  if (!bought) return prev?.canOz;
  if (size === null) return undefined;
  return !prev?.qty || prev.canOz === size ? size : undefined;
}

/** Adds a purchase. Returns what the item was before, so unticking can undo it. */
export function recordPurchase(name: string, amountText: string, storage?: StorageKind): PantryItem | null {
  const key = nameKey(name);
  if (isTapWater(name)) return loadPantry()[key] ?? null; // never stocked
  const bought = parseQty(amountText, name);
  const prev = loadPantry()[key];
  // Add to what's there if the units can be combined; otherwise the purchase replaces it.
  const qty = prev?.qty && bought ? (add(prev.qty, bought, name) ?? bought) : bought;
  // Perishables get an estimated use-by date. Adding to what's already there
  // keeps the earlier date — the older portion goes bad first.
  // Bought kept a different way (frozen this time, say), the new way's estimate applies.
  const estimate = storage ? useByFor(name, storage) : estimateUseBy(name);
  const keepPrev = !!prev?.useBy && !(storage && prev.storage && prev.storage !== storage);
  const useBy = keepPrev ? prev!.useBy : (estimate ?? undefined);
  const useByEstimated = keepPrev ? prev!.useByEstimated : estimate !== null;
  return setItem(key, {
    key,
    name: prev?.name ?? name,
    qty,
    boughtAt: Date.now(),
    updatedAt: Date.now(),
    useBy,
    useByEstimated,
    lastBought: bought ?? prev?.lastBought,
    storage: storage ?? prev?.storage,
    canOz: canOzAfter(prev, bought, canSizeIn(amountText)),
  });
}

export interface UseResult {
  name: string;
  left: string; // "≈ 3 lb left" or "used up"
}

/**
 * How much of each pantry item a recipe used (pantry key → name and amount), so it can be put back
 * later. `item`: the whole item as it was, when the meal used it up (so it comes back with its dates).
 */
export type UsedAmounts = Record<string, { name: string; qty: Qty; item?: PantryItem }>;

/**
 * Subtracts a recipe's ingredients (at the size made) from the pantry.
 * Returns what changed, a snapshot to undo it right away, and how much was used
 * (to put back later: pantryUse.ts). With `preview`, nothing is saved.
 */
export function useForRecipe(
  recipe: ScannedRecipe,
  scale: number,
  opts: { preview?: boolean; rescue?: boolean } = {},
): { changes: UseResult[]; undo: Record<string, PantryItem | null>; used: UsedAmounts; rescuedAt: number | null } {
  const pantry = { ...loadPantry() };
  const changes: UseResult[] = [];
  const undo: Record<string, PantryItem | null> = {};
  const taken: UsedAmounts = {};
  const rescued: Omit<Rescued, "at">[] = [];
  for (const ing of recipe.ingredients) {
    const key = nameKey(ingredientName(ing));
    const item = pantry[key];
    if (!item?.qty) continue;
    const used = parseQty(scaleAmount([ing.quantity, ing.unit].filter(Boolean).join(" "), scale), ing.name);
    if (!used) continue;
    const left = subtract(item.qty, used, ing.name);
    if (!left) continue; // can't compare (e.g. pounds vs cups of something with no known weight)
    if (!(key in undo)) undo[key] = item;
    // About to go bad, and used: food saved (for "You saved $X").
    const fresh = item.useBy !== undefined ? freshness(item.useBy) : "ok";
    const usedHere = subtract(item.qty, left, ing.name);
    if ((fresh === "today" || fresh === "soon") && usedHere && !isEmpty(usedHere)) rescued.push({ key, name: item.name, qty: usedHere });
    if (usedHere && !isEmpty(usedHere)) {
      const before = taken[key];
      // Both amounts are in the pantry item's own units, so they add up.
      taken[key] = { name: item.name, qty: before ? (add(before.qty, usedHere, item.name) ?? before.qty) : usedHere };
    }
    if (isEmpty(left)) {
      if (taken[key]) taken[key].item = undo[key] ?? item;
      delete pantry[key];
      changes.push({ name: item.name, left: "used up" });
    } else {
      pantry[key] = { ...item, qty: left, updatedAt: Date.now() };
      changes.push({ name: item.name, left: `≈ ${formatQty(left)} left` });
    }
  }
  if (opts.preview) return { changes, undo, used: taken, rescuedAt: null };
  savePantry(pantry);
  // A meal marked days later: whether food was about to go bad then isn't known, so no credit.
  const stamp = Date.now();
  const credited = opts.rescue !== false && rescued.length > 0;
  if (credited) noteRescued(rescued, stamp);
  return { changes, undo, used: taken, rescuedAt: credited ? stamp : null };
}

/**
 * Adds amounts back (a meal marked as made by mistake). Added to what's there now, so
 * anything bought since stays; an item that was used up comes back. Items whose amount
 * is now unknown, or in units that can't be added, are left as they are.
 */
export function putBack(used: UsedAmounts, rescuedAt: number[] = []): string[] {
  const p = { ...loadPantry() };
  const back: string[] = [];
  forgetRescuedAt(rescuedAt); // only this meal's "food saved", not another meal's
  for (const [key, { name, qty, item }] of Object.entries(used)) {
    const now = p[key];
    if (!now) p[key] = item ? { ...item, qty, updatedAt: Date.now() } : { key, name, qty, updatedAt: Date.now() };
    else if (now.qty) {
      const sum = add(now.qty, qty, name);
      if (!sum) continue;
      p[key] = { ...now, qty: sum, updatedAt: Date.now() };
    } else continue;
    back.push(name);
  }
  savePantry(p);
  return back;
}

export function restore(undo: Record<string, PantryItem | null>): void {
  forgetRescued(Object.keys(undo));
  const p = { ...loadPantry() };
  for (const [k, v] of Object.entries(undo)) {
    if (v) p[k] = v;
    else delete p[k];
  }
  savePantry(p);
}

export type PantryStatus =
  | { kind: "none" }
  | { kind: "unknown"; item: PantryItem } // have some, can't tell how much vs. what's needed
  | { kind: "expired"; item: PantryItem } // in the pantry but past its use-by date — doesn't count
  | { kind: "enough"; item: PantryItem }
  | { kind: "some"; item: PantryItem; short: Qty };

/** How the pantry compares with what a shopping-list item needs. */
export function statusFor(key: string, name: string, need: Qty | null, pantry: Pantry = loadPantry()): PantryStatus {
  const item = pantry[key];
  if (!item) return { kind: "none" };
  if (item.useBy !== undefined && freshness(item.useBy) === "past") return { kind: "expired", item };
  if (!item.qty || !need) return { kind: "unknown", item };
  const c = compare(item.qty, need, name);
  if (!c) return { kind: "unknown", item };
  return c.status === "enough" ? { kind: "enough", item } : { kind: "some", item, short: c.short };
}

/** " · about 4 cans (15 oz)" for canned food kept by weight; "" otherwise. */
export function canNote(item: PantryItem, qty: Qty | null = item.qty): string {
  if (!qty) return "";
  // Kept fresh, frozen or dry (set by the cook): not cans, whatever it was once bought in.
  const canned = (item.storage ?? (item.canOz !== undefined ? "canned" : guessStorage(item.name))) === "canned";
  const cans = canned ? inCans(item.name, qty, item.canOz) : null;
  return cans ? ` · ${cans}` : "";
}

export const boughtWhen = (item: PantryItem) =>
  item.boughtAt ? new Date(item.boughtAt).toLocaleDateString([], { month: "short", day: "numeric" }) : null;

export interface UseSoon {
  item: PantryItem;
  recipes: { id: string; title: string }[];
}

/** "Use soon" alerts the cook closed (✕): item key → the use-by date it was closed for. Synced. */
const HIDDEN_KEY = "recipe-builder.useSoonHidden";
function loadHidden(): Record<string, number> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/**
 * Closes an item's "Use soon" alert. It stays closed for this use-by date only: buying more or
 * changing the date brings it back. The item itself stays in the pantry.
 */
export function hideUseSoon(item: PantryItem): void {
  if (item.useBy === undefined) return;
  const pantry = loadPantry();
  // Only items still in the pantry with that date are kept, so the list doesn't grow forever.
  const kept = Object.fromEntries(Object.entries(loadHidden()).filter(([k, at]) => pantry[k]?.useBy === at));
  try {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify({ ...kept, [item.key]: item.useBy }));
  } catch {
    /* it just shows again next time */
  }
}

/** Pantry items past their date or within 3 days, soonest first, with recipes that use them (not ones the cook closed). */
export function useSoon(recipes: { id: string; title: string; ingredients: { name: string }[] }[], now = Date.now()): UseSoon[] {
  const hidden = loadHidden();
  const soon = Object.values(loadPantry())
    .filter((it) => it.useBy !== undefined && freshness(it.useBy, now) !== "ok" && hidden[it.key] !== it.useBy)
    .sort((a, b) => a.useBy! - b.useBy!);
  return soon.map((item) => ({
    item,
    recipes: recipes.filter((r) => r.ingredients.some((i) => nameKey(i.name) === item.key)).map((r) => ({ id: r.id, title: r.title })),
  }));
}
