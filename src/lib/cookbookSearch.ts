import { duplicatesOf } from "./duplicates";
import type { Cookbook, SharedRecipe } from "./family";
import type { SavedRecipe } from "./schema";
import { searchRecipe, type SearchScope } from "./search";

/**
 * Searching Recipes also looks in your cookbooks, so you don't have to open each cookbook
 * to find a recipe. Recipes you already have a copy of aren't shown twice.
 */
export interface CookbookEntry {
  book: Pick<Cookbook, "id" | "name">;
  item: SharedRecipe;
}
export interface CookbookHit {
  /** Where tapping it goes: the first cookbook it's in. */
  bookId: string;
  docId: string;
  title: string;
  /** Every cookbook it's in (the same person can share it to several). */
  books: string[];
  sharedByName: string;
  /** You shared it (and no longer have your own copy). */
  byMe: boolean;
  ingredientHits: string[];
}

/** Every recipe in every cookbook you're in, and how many cookbooks couldn't be read. */
export async function loadCookbookEntries(): Promise<{ entries: CookbookEntry[]; missed: number }> {
  const { bookRecipes, myCookbooks } = await import("./family"); // only when someone searches
  const books = await myCookbooks();
  // One cookbook that can't be read (just deleted, or you were taken off it) doesn't lose the others.
  const lists = await Promise.allSettled(books.map(async (b) => (await bookRecipes(b.id)).map((item) => ({ book: { id: b.id, name: b.name }, item }))));
  if (books.length > 0 && lists.every((l) => l.status === "rejected")) throw (lists[0] as PromiseRejectedResult).reason;
  const entries = lists.flatMap((l) => (l.status === "fulfilled" ? l.value : []));
  // Others write these: one that isn't a whole recipe is skipped rather than breaking search.
  const whole = entries.filter(({ item }) => typeof item.recipe?.title === "string" && Array.isArray(item.recipe.ingredients));
  return { entries: whole, missed: lists.filter((l) => l.status === "rejected").length };
}

/** Cookbook recipes matching the search, leaving out ones you have your own copy of. */
export function searchCookbooks(entries: CookbookEntry[], mine: SavedRecipe[], myUid: string | null, query: string, scope: SearchScope): CookbookHit[] {
  if (!query.trim()) return [];
  // Only your recipes that this search finds (and so are listed above) stand in for a cookbook's copy.
  const listed = mine.filter((r) => searchRecipe(r, query, scope).match);
  const myIds = new Set(listed.map((r) => r.id));
  const out = new Map<string, CookbookHit>();
  for (const { book, item } of entries) {
    // Searchable by who shared it too, as in the cookbook itself ("grandma").
    const found = searchRecipe({ ...item.recipe, tags: [...(item.recipe.tags ?? []), item.sharedByName] }, query, scope);
    if (!found.match) continue;
    // Your copy is already in the list above: the one you shared it from, else a matching recipe
    // of yours (the same rule as "your copy" on the cookbook recipe's page), found by this search too.
    if (item.sharedBy === myUid && myIds.has(item.sourceId)) continue;
    if (duplicatesOf({ ...item.recipe }, listed).length > 0) continue;
    const key = `${item.sharedBy}:${item.sourceId}`;
    const seen = out.get(key);
    if (seen) {
      if (!seen.books.includes(book.name)) seen.books.push(book.name);
      continue;
    }
    out.set(key, {
      bookId: book.id,
      docId: item.id,
      title: item.recipe.title,
      books: [book.name],
      sharedByName: item.sharedByName,
      byMe: item.sharedBy === myUid,
      ingredientHits: found.ingredientHits,
    });
  }
  return [...out.values()].sort((a, b) => a.title.localeCompare(b.title));
}
