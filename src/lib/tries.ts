import { ingredientText } from "./quantity";
import type { SavedRecipe, ScannedRecipe } from "./schema";

/**
 * A recipe's history while the cook perfects it: every change keeps the version
 * before it as a "try", so they can see where it started, what each change was,
 * how it was rated, and go back. The recipe itself is always the latest try.
 *
 * Only the recipe's text is kept (no photos: each recipe is stored as one cloud
 * document with a size limit). The first try is always kept; after that, the most
 * recent ones (MAX_TRIES in all). History stays on the cook's account: sharing to a
 * cookbook or The Mix copies only the recipe's text (docs/DECISIONS.md).
 */
export type TryContent = Pick<ScannedRecipe, "title" | "servings" | "time" | "ingredients" | "steps" | "notes"> & {
  /** The "double-check" notes that went with this version (not counted as a change). */
  warnings?: string[];
};
export type TryHow = "start" | "edit" | "perfect" | "restore";
export interface TryNote {
  at: number;
  how: TryHow;
  /** What changed and why, in the cook's words or Perfect it's. */
  note: string;
}
export interface RecipeTry extends TryNote {
  recipe: TryContent;
  /** The stars and "make again" it had when it was replaced. */
  rating?: number;
  makeAgain?: boolean;
}

export const MAX_TRIES = 30;
/** Hand edits this close together are one try (fixing a typo shouldn't add one). */
export const EDIT_GROUP_MS = 30 * 60_000;
/** Roughly what the history may take up in the recipe's cloud document (its limit is about 1 MB). */
const MAX_BYTES = 350_000;

export const contentOf = (r: TryContent): TryContent => ({
  title: r.title,
  servings: r.servings,
  time: r.time,
  ingredients: r.ingredients,
  steps: r.steps,
  notes: r.notes,
  warnings: r.warnings ?? [],
});
/** The same recipe text (the "double-check" notes don't count: hiding them isn't a new try). */
export const sameContent = (a: TryContent, b: TryContent) => {
  const text = (r: TryContent) => JSON.stringify({ ...contentOf(r), warnings: undefined });
  return text(a) === text(b);
};

/** The current version's note: where it started, unless a change made it. */
export const currentNote = (r: SavedRecipe): TryNote => r.tryNote ?? { at: r.createdAt, how: "start", note: "" };

/**
 * `after` is `before` with its recipe changed (by hand, Perfect it, or going back). Keeps
 * `before`'s version as a try, unless nothing in the recipe changed, or this is another
 * hand edit soon after the last one with no note (the version before that edit is kept already).
 */
export function recordTry(before: SavedRecipe, after: SavedRecipe, how: Exclude<TryHow, "start">, note = "", now = Date.now()): SavedRecipe {
  if (sameContent(before, after)) return after;
  const cur = currentNote(before);
  const text = note.trim().slice(0, 500);
  if (how === "edit" && !text && cur.how === "edit" && now - cur.at < EDIT_GROUP_MS) return { ...after, tries: before.tries, tryNote: cur };
  const kept: RecipeTry = { ...cur, recipe: contentOf(before), rating: before.rating, makeAgain: before.makeAgain };
  const next: SavedRecipe = { ...after, tries: trim([...(before.tries ?? []), clean(kept)]), tryNote: { at: now, how, note: text } };
  // A new version from Perfect it hasn't been cooked yet: its stars start empty (the old ones stay
  // on the try it replaced). Going back brings back that try's own (restoreTry). A hand edit keeps them.
  if (how === "perfect") delete next.rating, delete next.makeAgain;
  return next;
}

/** Drops undefined fields (the cloud copy can't hold them). */
const clean = (t: RecipeTry): RecipeTry => JSON.parse(JSON.stringify(t)) as RecipeTry;

/** At most MAX_TRIES and MAX_BYTES: the first try always stays, then the most recent. */
function trim(list: RecipeTry[]): RecipeTry[] {
  let out = list.length > MAX_TRIES ? [list[0], ...list.slice(list.length - MAX_TRIES + 1)] : list;
  while (out.length > 2 && JSON.stringify(out).length > MAX_BYTES) out = [out[0], ...out.slice(2)];
  return out;
}

export interface NumberedTry extends RecipeTry {
  /** 1 = where it started. */
  n: number;
  current: boolean;
}

/** Every try, oldest first, with the current version last. */
export function allTries(r: SavedRecipe): NumberedTry[] {
  const past = r.tries ?? [];
  // A trimmed history still numbers tries in order; the first is always "where it started".
  return [
    ...past.map((t, i) => ({ ...t, n: i + 1, current: false })),
    { ...currentNote(r), recipe: contentOf(r), rating: r.rating, makeAgain: r.makeAgain, n: past.length + 1, current: true },
  ];
}

/** Go back to an earlier try: it becomes the current version, and the version you're leaving is kept too. */
export function restoreTry(r: SavedRecipe, index: number, now = Date.now()): SavedRecipe {
  const t = r.tries?.[index];
  if (!t || sameContent(r, t.recipe)) return r;
  // Named by its date, not its number: numbers move when old tries are let go.
  const when = new Date(t.at).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  const note = t.how === "start" ? "Went back to where it started" : `Went back to the try from ${when}`;
  const out: SavedRecipe = { ...recordTry(r, { ...r, ...t.recipe, warnings: t.recipe.warnings ?? [] }, "restore", note, now) };
  delete out.rating, delete out.makeAgain;
  return { ...out, ...(t.rating !== undefined && { rating: t.rating }), ...(t.makeAgain !== undefined && { makeAgain: t.makeAgain }) };
}

/** What a try's lines are, for comparing two tries. */
export const ingredientLines = (r: TryContent) => r.ingredients.map((i) => ingredientText(i, 1));
export const stepLines = (r: TryContent) => r.steps.map((s) => s.segments.map((x) => x.text).join("").trim());

export type DiffLine = { kind: "same" | "added" | "removed"; text: string };
/** Line-by-line differences from `a` to `b` (longest common run), in `b`'s order. */
export function diffLines(a: string[], b: string[]): DiffLine[] {
  const n = a.length, m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) out.push({ kind: "same", text: b[j] }), i++, j++;
    else if (j < m && (i >= n || lcs[i][j + 1] >= lcs[i + 1][j])) out.push({ kind: "added", text: b[j++] });
    else out.push({ kind: "removed", text: a[i++] });
  }
  return out;
}

/** "2 ingredients changed, 1 step changed": a one-line summary of a try against the one before. */
export function changeSummary(before: TryContent, after: TryContent): string {
  const count = (d: DiffLine[]) => Math.max(d.filter((x) => x.kind === "added").length, d.filter((x) => x.kind === "removed").length);
  const ing = count(diffLines(ingredientLines(before), ingredientLines(after)));
  const steps = count(diffLines(stepLines(before), stepLines(after)));
  const parts = [
    ing && `${ing} ingredient${ing === 1 ? "" : "s"}`,
    steps && `${steps} step${steps === 1 ? "" : "s"}`,
    before.title !== after.title && "title",
    (before.notes ?? "") !== (after.notes ?? "") && "notes",
    (before.servings !== after.servings || before.time !== after.time) && "servings or time",
  ].filter(Boolean);
  return parts.length ? `Changed: ${parts.join(", ")}` : "No changes to the recipe";
}

/** Earlier tries in a few words each, for Perfect it (what was tried, how it went). */
export function triesForAi(r: SavedRecipe): string[] {
  const list = allTries(r);
  if (list.length < 2) return [];
  return list.slice(-8).map((t) => {
    const how = t.how === "start" ? "where it started" : t.note || (t.how === "edit" ? "edited by hand" : t.how);
    const rated = [t.rating ? `${t.rating}★` : "", t.makeAgain === true ? "would make again" : t.makeAgain === false ? "wouldn't make again" : ""].filter(Boolean).join(", ");
    return `Try ${t.n}${t.current ? " (current)" : ""}: ${how}${rated ? ` — rated ${rated}` : ""}`;
  });
}
