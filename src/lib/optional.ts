/**
 * Optional ingredients. An ingredient is optional when the word "optional" is in its
 * note ("chives, optional") or name ("chives (optional)"), the way recipes write it.
 * Nothing new is stored: recipes read from cards, written by Cardamix, typed by hand,
 * shared or published in the Mix all work as they are (docs/DECISIONS.md).
 *
 * What it changes: the shopping list labels it "optional" (unless another recipe on the
 * list needs it), and "Cook with what I have" doesn't count it as missing.
 */
// "not optional" / "non-optional" say the opposite. (No lookbehind: older Safari can't parse it.)
const NEGATED = /\b(?:not|non)[\s-]*optional\b/gi;
const WORD = /\boptional\b/i;
const says = (text: string) => WORD.test(text.replace(NEGATED, " "));

export function isOptional(ing: { name: string; preparation: string | null }): boolean {
  return says(ing.name) || says(ing.preparation ?? "");
}

/** The edit screen's name text ("chives, minced") with "optional" added or taken out. */
export function withOptional(text: string, on: boolean): string {
  if (on) return says(text) || !text.trim() ? text : `${text.trim()}, optional`;
  if (!says(text)) return text;
  const kept: string[] = [];
  // Set aside "not optional" so only the plain word is taken out.
  const masked = text.replace(NEGATED, (m) => `\u0000${kept.push(m) - 1}\u0000`);
  return masked
    .replace(/\boptional\b\s*[:;,\-–—]?\s*/gi, "") // the word and the separator after it
    .replace(/[\s,;:\-–—]+\)/g, ")") // "(for garnish, )" → "(for garnish)"
    .replace(/\(\s+/g, "(")
    .replace(/\(\s*\)/g, " ") // "chives ()" → "chives"
    .replace(/\s*,(\s*,)+/g, ",")
    .replace(/\s+([,;)])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,;:\-–—]+|[\s,;:\-–—]+$/g, "")
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => kept[Number(i)]);
}
