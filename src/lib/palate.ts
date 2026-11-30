/**
 * "What you like": short notes about the cook's taste ("Likes bold heat", "Finds most
 * dishes too salty"). Cardamix adds what it learns from Perfect it; the cook can add,
 * and remove anything, in Settings. Used when Cardamix writes or improves a recipe
 * for them, as a guide. Nothing is learned that the cook can't see here.
 * Synced like the avoid list (stateSync "palate").
 */
export interface Liking {
  text: string;
  /** Who added it: the cook, or Cardamix (learned). */
  from: "you" | "cardamix";
  at: number;
}

const KEY = "recipe-builder.palate";
export const MAX_LIKINGS = 25;
const MAX_TEXT = 120;
let memory: Liking[] = [];

const valid = (x: unknown): x is Liking =>
  !!x && typeof x === "object" && typeof (x as Liking).text === "string" && ((x as Liking).from === "you" || (x as Liking).from === "cardamix") && typeof (x as Liking).at === "number";

export function loadPalate(): Liking[] {
  let raw: string | null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return memory; // storage blocked: this visit's copy
  }
  // Nothing saved (or removed by a sync from another device): nothing, not this visit's old copy.
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? list.filter(valid) : [];
  } catch {
    return []; // damaged
  }
}

function save(list: Liking[]): Liking[] {
  memory = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(list)); // stateSync notices and syncs it
  } catch {
    /* kept for this session */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("palate-changed"));
  return list;
}

/** For spotting repeats: case, accents' forms and punctuation don't count; any alphabet works. */
const key = (t: string) => t.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Adds notes (trimmed, no repeats). Over the limit, the oldest notes Cardamix learned go
 * first; the cook's own go only if there's nothing else. Returns the notes actually added.
 */
export function addLikings(texts: string[], from: Liking["from"], now = Date.now()): Liking[] {
  const list = loadPalate();
  const seen = new Set(list.map((l) => key(l.text)));
  const added: Liking[] = [];
  for (const t of texts) {
    const text = t.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
    if (!text || seen.has(key(text))) continue;
    seen.add(key(text));
    added.push({ text, from, at: now });
  }
  if (!added.length) return [];
  let next = [...list, ...added];
  while (next.length > MAX_LIKINGS) {
    const i = next.findIndex((l) => l.from === "cardamix" && !added.includes(l));
    next.splice(i >= 0 ? i : 0, 1);
  }
  save(next);
  return added.filter((a) => next.includes(a));
}

/** Removes one note (by its text). */
export function removeLiking(text: string): void {
  save(loadPalate().filter((l) => l.text !== text));
}

/** The notes as text, for the AI. */
export const palateLines = (list: Liking[] = loadPalate()) => list.map((l) => l.text);
