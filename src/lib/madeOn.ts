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
 */
const dayOf = (at: number) => dayKey(new Date(at));

/** What marking it made would take out of the pantry (nothing is changed). The recipe as cooked: chosen substitutes in. */
export const pantryPreview = (recipe: SavedRecipe, scale: number): UseResult[] => useForRecipe(applySwaps(recipe), scale, { preview: true }).changes;

/** Marks it made on the day of `at`; with `takeFromPantry`, also uses what it needs from the pantry. Returns the recipe to save. */
export function markMadeOnDay(
  recipe: SavedRecipe,
  at: number,
  opts: { takeFromPantry: boolean; scale: number },
  now = Date.now(),
): { recipe: SavedRecipe; changes: UseResult[] } {
  const updated = markMadeOn(recipe, at, now);
  if (updated === recipe || !opts.takeFromPantry) return { recipe: updated, changes: [] };
  const { changes, used } = useForRecipe(applySwaps(recipe), opts.scale);
  recordUse(recipe.id, dayOf(at), used, now);
  return { recipe: updated, changes };
}

/** Takes away the "made" mark for that day and puts back what Cardamix took from the pantry for it. Returns the recipe to save and what went back. */
export function undoMadeOnDay(recipe: SavedRecipe, at: number, now = Date.now()): { recipe: SavedRecipe; putBack: string[] } {
  const rec = takeUse(recipe.id, dayOf(at), now);
  return { recipe: removeMadeDay(recipe, at), putBack: rec ? putBack(rec.used) : [] };
}
