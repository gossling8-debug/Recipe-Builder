import type { UsedAmounts } from "./pantry";
import { add, isEmpty, subtract } from "./qty";

/**
 * What Cardamix took out of the pantry for each meal it was told was made (recipe and day),
 * so "Undo made" can put exactly that back, even days later. Kept 30 days; synced like the
 * pantry (stateSync "pantryUse").
 */
export interface UseRecord {
  at: number;
  used: UsedAmounts;
  /** When its "food saved" credits were noted (rescued.ts), to take back just those. */
  rescuedAt?: number[];
}
type Records = Record<string, UseRecord>;

const KEY = "recipe-builder.pantryUse";
const KEEP_MS = 30 * 86_400_000;

/** "Sunday's dinner of this recipe": recipe id plus the day (local "2026-11-30"). */
export const useKey = (recipeId: string, day: string) => `${recipeId}|${day}`;

function load(): Records {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Records) : {};
  } catch {
    return {};
  }
}

function save(r: Records, now: number) {
  const kept = Object.fromEntries(Object.entries(r).filter(([, v]) => v && typeof v.at === "number" && now - v.at < KEEP_MS));
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    /* this visit only: "Undo made" just won't put things back */
  }
}

/**
 * Remember what a made meal used (nothing to remember if it used nothing from the pantry).
 * `fresh`: the day wasn't marked made before, so any older record for it is stale (its mark was
 * removed some other way) and is replaced, not added to.
 */
export function recordUse(
  recipeId: string,
  day: string,
  used: UsedAmounts,
  opts: { fresh: boolean; rescuedAt?: number | null },
  now = Date.now(),
): void {
  const all = load();
  const prev = opts.fresh ? undefined : all[useKey(recipeId, day)];
  if (opts.fresh) delete all[useKey(recipeId, day)];
  if (!Object.keys(used).length) return save(all, now);
  // Marked twice for the same day (e.g. "Made it today", then "I made this — update my pantry"): both amounts were taken.
  const merged: UsedAmounts = { ...(prev?.used ?? {}) };
  for (const [k, v] of Object.entries(used)) merged[k] = prev?.used[k] ? sumOrKeep(prev.used[k], v) : v;
  const rescuedAt = [...(prev?.rescuedAt ?? []), ...(opts.rescuedAt ? [opts.rescuedAt] : [])];
  save({ ...all, [useKey(recipeId, day)]: { at: now, used: merged, ...(rescuedAt.length ? { rescuedAt } : {}) } }, now);
}

/** The quick undo right after "I made this" put its own amounts back: take just those off the record (keeping any earlier marking's). */
export function forgetUse(recipeId: string, day: string, used: UsedAmounts, rescuedAt: number | null, now = Date.now()): void {
  const all = load();
  const rec = all[useKey(recipeId, day)];
  if (!rec) return;
  const left: UsedAmounts = {};
  for (const [k, v] of Object.entries(rec.used)) {
    const mine = used[k];
    if (!mine) left[k] = v;
    else {
      const rest = subtract(v.qty, mine.qty, v.name);
      if (rest && !isEmpty(rest)) left[k] = { ...v, qty: rest };
    }
  }
  const credits = (rec.rescuedAt ?? []).filter((t) => t !== rescuedAt);
  if (Object.keys(left).length) all[useKey(recipeId, day)] = { ...rec, used: left, ...(credits.length ? { rescuedAt: credits } : { rescuedAt: undefined }) };
  else delete all[useKey(recipeId, day)];
  save(all, now);
}

/** The recipe's whole made history was cleared: nothing left to undo, so forget what its meals used. */
export function forgetUsesFor(recipeId: string, now = Date.now()): void {
  const all = load();
  save(Object.fromEntries(Object.entries(all).filter(([k]) => !k.startsWith(`${recipeId}|`))), now);
}

/** Two records of the same item for one meal: keep both amounts when they add up, else the newer one. */
const sumOrKeep = (a: UsedAmounts[string], b: UsedAmounts[string]) => {
  const sum = add(a.qty, b.qty, b.name);
  return sum ? { name: b.name, qty: sum } : b;
};

/** Takes (and forgets) what a meal used, to put it back. Null if Cardamix took nothing for it. */
export function takeUse(recipeId: string, day: string, now = Date.now()): UseRecord | null {
  const all = load();
  const rec = all[useKey(recipeId, day)];
  if (!rec) return null;
  delete all[useKey(recipeId, day)];
  save(all, now);
  return rec;
}

/** Whether Cardamix took something out of the pantry for this meal. */
export const hasUse = (recipeId: string, day: string) => !!load()[useKey(recipeId, day)];
