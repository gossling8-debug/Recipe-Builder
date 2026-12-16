/**
 * After a recipe is added, Cardamix offers to put it in your family cookbooks too. Asking
 * the server which cookbooks you're in can take a while on a slow connection, and the cook
 * shouldn't wait for it: this phone remembers whether you're in any, so most people (in
 * none) go straight to their recipe, and the question waits at most a few seconds.
 */
const KEY = "recipe-builder.inCookbooks"; // "1": in at least one; "0": in none

/** Whether you were in any cookbook when this phone last checked; null if it never has. */
export function knownInCookbooks(): boolean | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "1" ? true : v === "0" ? false : null;
  } catch {
    return null;
  }
}

export function rememberInCookbooks(any: boolean): void {
  try {
    localStorage.setItem(KEY, any ? "1" : "0");
  } catch {
    /* this visit only */
  }
}

/** How long the cook waits for the cookbooks before going straight to the recipe. */
export const PROMPT_WAIT_MS = 4000;

/** The cookbooks to offer, or null to skip the question (none, too slow, or couldn't load). */
export function cookbooksToOffer<T>(load: () => Promise<T[]>, wait = PROMPT_WAIT_MS): Promise<T[] | null> {
  const loaded = load().then(
    (books) => {
      rememberInCookbooks(books.length > 0);
      return books.length ? books : null;
    },
    () => null,
  );
  // In none last time: don't wait at all (the check above still runs, to notice a new one).
  if (knownInCookbooks() === false) return Promise.resolve(null);
  return Promise.race([loaded, new Promise<null>((resolve) => setTimeout(() => resolve(null), wait))]);
}
