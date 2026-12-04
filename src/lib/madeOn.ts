import { markMadeOn, removeMadeDay } from "./made";
import { putBack, useForRecipe, type UseResult } from "./pantry";
import { recordUse, takeUse } from "./pantryUse";
import type { SavedRecipe } from "./schema";
import { applySwaps } from "./swaps";
import { dayKey } from "./week";

/**
 * Fixing what was made after the fact: a planned dinner nobody marked, a meal cooked
 * without a plan, or one marked by mistake. Marking can also take what the recipe used
 * out of the pantry (the cook sees what first: `pantryPreview`); undoing puts back exactly
 * what Cardamix took for that meal (pantryUse.ts), added to what's there now.
 *
 * The recipe is saved first and the pantry changed only once that worked, so a failed save
 * (offline) changes nothing, and trying again can't take or put back the food twice.
 */
const dayOf = (at: number) => dayKey(new Date(at));

/** What marking it made would take out of the pantry (nothing is changed). The recipe as cooked: chosen substitutes in. */
export const pantryPreview = (recipe: SavedRecipe, scale: number): UseResult[] => useForRecipe(applySwaps(recipe), scale, { preview: true }).changes;

/**
 * Marks it made on the day of `at` and saves it with `save`; then, with `takeFromPantry`, uses
 * what it needs from the pantry. A day already marked changes nothing. Throws if saving fails.
 */
export async function markMadeOnDay(
  recipe: SavedRecipe,
  at: number,
  opts: { takeFromPantry: boolean; scale: number },
  save: (r: SavedRecipe) => Promise<void>,
  now = Date.now(),
): Promise<{ recipe: SavedRecipe; changes: UseResult[] }> {
  const updated = markMadeOn(recipe, at, now);
  if (updated === recipe) return { recipe, changes: [] };
  await save(updated);
  if (!opts.takeFromPantry) return { recipe: updated, changes: [] };
  const today = dayOf(at) === dayOf(now);
  const { changes, used, rescuedAt } = useForRecipe(applySwaps(recipe), opts.scale, { rescue: today });
  recordUse(recipe.id, dayOf(at), used, { fresh: true, rescuedAt }, now);
  return { recipe: updated, changes };
}

/**
 * Takes away the "made" mark for that day and saves it with `save`; then puts back what
 * Cardamix took from the pantry for it. Returns the saved recipe and what went back.
 */
export async function undoMadeOnDay(
  recipe: SavedRecipe,
  at: number,
  save: (r: SavedRecipe) => Promise<void>,
  now = Date.now(),
): Promise<{ recipe: SavedRecipe; putBack: string[] }> {
  const updated = removeMadeDay(recipe, at);
  await save(updated);
  const rec = takeUse(recipe.id, dayOf(at), now);
  return { recipe: updated, putBack: rec ? putBack(rec.used, rec.rescuedAt) : [] };
}
