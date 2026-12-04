import { scaleAmount } from "./quantity";
import type { ScannedRecipe } from "./schema";

/**
 * "Combine all ingredients", "add the remaining ingredients", "stir in everything else": the
 * step names no ingredient, so the cook would have to look back at the list (what the app
 * exists to avoid). This works out which ones it means:
 * - the ingredients no step names (those used earlier are already in; those used later aren't
 *   part of "all" yet), plus the rest of a "divided" one an earlier step used part of;
 * - only from the step's own section when the recipe has sections (Batter / Frosting), and
 *   nothing at all if which section can't be told: a wrong list is worse than none;
 * - never a garnish, "for serving" or optional line;
 * - each listed once: a second "everything else" step doesn't repeat the first one's list.
 * Only steps that put things together ("combine", "add", "stir in"…) count, not "Gather all
 * ingredients". Shown under the step; works on recipes already saved.
 */
const VERB = String.raw`(?:combine|add|stir|mix|whisk|fold|toss|blend|place|put|pour|layer|throw|dump|process|pulse|beat|pur[eé]e)`;
const ALL = String.raw`(?:(?:all|the rest)\s+(?:of\s+)?(?:the\s+)?(?:remaining\s+|other\s+)?ingredients|(?:remaining|other)\s+ingredients|everything\s+else)`;
const ALL_OF_THEM = new RegExp(String.raw`\b${VERB}\b[^.;!?]*?\b${ALL}\b`, "i");
const NOT_MIXED_IN = /\b(optional|for serving|to serve|for garnish|garnish(ed)?|for topping)\b/i;

export interface ImpliedIngredient {
  index: number;
  name: string;
  /** The list's amount at this size ("1½ cups"), "remaining" for the rest of a divided one, or "". */
  amount: string;
  /** The list's note ("drained"), or null. */
  note: string | null;
}

type RecipeParts = Pick<ScannedRecipe, "ingredients" | "steps">;

/** For each step, the ingredients it means by "all ingredients" (and similar); [] for most steps. */
export function impliedByStep(recipe: RecipeParts, scale = 1): ImpliedIngredient[][] {
  const named = new Set<number>();
  const finished = new Set<number>(); // a step used "the remaining" of it
  for (const st of recipe.steps)
    for (const s of st.segments)
      if (s.ingredient_index !== null) {
        named.add(s.ingredient_index);
        if (s.amount && /\b(remaining|rest)\b/i.test(s.amount)) finished.add(s.ingredient_index);
      }
  const divided = (i: number) => /\bdivided\b/i.test(`${recipe.ingredients[i].preparation ?? ""} ${recipe.ingredients[i].name}`);
  const partly = (i: number) => named.has(i) && divided(i) && !finished.has(i);
  const candidates = recipe.ingredients
    .map((_, i) => i)
    .filter((i) => (!named.has(i) || partly(i)) && !NOT_MIXED_IN.test(`${recipe.ingredients[i].preparation ?? ""} ${recipe.ingredients[i].name}`));
  const sections = [...new Set(recipe.ingredients.map((x) => x.section?.trim().toLowerCase() || null))];

  const listed = new Set<number>();
  return recipe.steps.map((step) => {
    const words = step.segments
      .filter((s) => s.ingredient_index === null)
      .map((s) => s.text)
      .join("");
    if (!ALL_OF_THEM.test(words)) return [];
    let pool = candidates;
    if (sections.length > 1) {
      const section = sectionOf(step, recipe, sections, words);
      if (section === undefined) return [];
      pool = pool.filter((i) => (recipe.ingredients[i].section?.trim().toLowerCase() || null) === section);
    }
    const out = pool.filter((i) => !listed.has(i));
    out.forEach((i) => listed.add(i));
    return out.map((index) => {
      const ing = recipe.ingredients[index];
      const note = (ing.preparation ?? "").replace(/,?\s*\bdivided\b,?/i, "").trim();
      return {
        index,
        name: ing.name,
        amount: partly(index) ? "remaining" : scaleAmount([ing.quantity, ing.unit].map((x) => x.trim()).filter(Boolean).join(" "), scale),
        note: note && !/^or\s/i.test(note) ? note : null,
      };
    });
  });
}

/** Which section a step is about: one it names ("for the frosting"), else the one its named ingredients are in. Undefined if it can't be told. */
function sectionOf(step: RecipeParts["steps"][number], recipe: RecipeParts, sections: (string | null)[], words: string): string | null | undefined {
  const text = words.toLowerCase();
  const said = sections.filter((s): s is string => !!s && new RegExp(String.raw`\b${escape(s.replace(/^(for )?the /, ""))}\b`).test(text));
  if (said.length === 1) return said[0];
  const own = new Set(
    step.segments.filter((s) => s.ingredient_index !== null).map((s) => recipe.ingredients[s.ingredient_index!]?.section?.trim().toLowerCase() || null),
  );
  return own.size === 1 ? [...own][0] : undefined;
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The ingredients one step means by "all ingredients", or [] if it doesn't say that. */
export const impliedIngredients = (recipe: RecipeParts, stepIndex: number, scale = 1): ImpliedIngredient[] => impliedByStep(recipe, scale)[stepIndex] ?? [];

/** "1 cup salsa, 2 cans black beans, drained, salt" for a line under the step. */
export const impliedText = (list: ImpliedIngredient[]) =>
  list.map((x) => `${x.amount ? `${x.amount} ` : ""}${x.name}${x.note ? `, ${x.note}` : ""}`).join("; ");
