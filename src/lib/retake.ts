import type { Origin, SavedRecipe, ScannedRecipe } from "./schema";
import { recordTry } from "./tries";

/**
 * "Retake the photo": a new reading of the same card replaces the recipe's text,
 * but everything the cook added stays: the star, labels, own notes, dish photo, who
 * likes it, when it was made. Swaps switch themselves off if the ingredients changed
 * (swaps.ts). The old "double-check" notes go; the new reading brings its own.
 * The reading it replaces is kept in the recipe's history (tries.ts).
 */
export function retakeInto(
  old: SavedRecipe,
  read: ScannedRecipe & { origin?: Origin },
  photos: string[],
  cost: number,
  now = Date.now(),
): SavedRecipe {
  const replaced: SavedRecipe = {
    ...old,
    ...read,
    id: old.id,
    createdAt: old.createdAt,
    tags: old.tags?.length ? old.tags : read.tags,
    photos,
    importCost: (old.importCost ?? 0) + cost,
    warningsChecked: undefined,
    updatedAt: now,
  };
  return recordTry(old, replaced, "edit", "Retook the photo", now);
}
