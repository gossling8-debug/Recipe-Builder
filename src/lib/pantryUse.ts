import type { UsedAmounts } from "./pantry";
import { add } from "./qty";

/**
 * What Cardamix took out of the pantry for each meal it was told was made (recipe and day),
 * so "Undo made" can put exactly that back, even days later. Kept 30 days; synced like the
 * pantry (stateSync "pantryUse").
 */
export interface UseRecord {
  at: number;
  used: UsedAmounts;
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

/** Remember what a made meal used (nothing to remember if it used nothing from the pantry). */
export function recordUse(recipeId: string, day: string, used: UsedAmounts, now = Date.now()): void {
  if (!Object.keys(used).length) return;
  const all = load();
  const prev = all[useKey(recipeId, day)];
  // Marked twice for the same day (e.g. from the recipe and from the week): both amounts were taken.
  const merged: UsedAmounts = { ...(prev?.used ?? {}) };
  for (const [k, v] of Object.entries(used)) merged[k] = prev?.used[k] ? sumOrKeep(prev.used[k], v) : v;
  save({ ...all, [useKey(recipeId, day)]: { at: now, used: merged } }, now);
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
