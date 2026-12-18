/**
 * After a recipe is added, Cardamix offers to put it in your family cookbooks too. The
 * recipe opens straight away and the question appears over it once your cookbooks have
 * loaded, however long the server takes, so nobody waits on a blank screen and nobody
 * in a cookbook misses the question. This phone remembers whether you're in any, so
 * people in none aren't asked the server before seeing their recipe.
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

/** The cookbooks to offer, or null to skip the question (in none, or they couldn't load). */
export function cookbooksToOffer<T>(load: () => Promise<T[]>): Promise<T[] | null> {
  const loaded = load().then(
    (books) => {
      rememberInCookbooks(books.length > 0);
      return books.length ? books : null;
    },
    () => null,
  );
  // In none last time: skip now (the check above still runs, to notice a new one next time).
  return knownInCookbooks() === false ? Promise.resolve(null) : loaded;
}

// The recipe just added, whose page should ask about cookbooks once it opens. Kept for the
// visit (not just in memory), so a reload on the way (e.g. picking up an update) doesn't lose it.
const OFFER_KEY = "recipe-builder.offerCookbooks";
let offerFor: string | null = null; // when the browser won't keep it

/** Ask about cookbooks on this recipe's page, which is about to open. */
export function offerCookbooksOn(id: string): void {
  offerFor = id;
  try {
    sessionStorage.setItem(OFFER_KEY, id);
  } catch {
    /* in memory only */
  }
}

/** Whether this recipe's page should ask (once: taking it clears it). */
export function takeCookbookOffer(id: string): boolean {
  let pending = offerFor;
  try {
    pending = sessionStorage.getItem(OFFER_KEY) ?? pending;
  } catch {
    /* in memory only */
  }
  if (pending !== id) return false;
  offerFor = null;
  try {
    sessionStorage.removeItem(OFFER_KEY);
  } catch {
    /* in memory only */
  }
  return true;
}
