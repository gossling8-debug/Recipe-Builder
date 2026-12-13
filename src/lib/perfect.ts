import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { describeApiError, makeClient, requestOptions, ScanError } from "./claude";
import { createModel, cutOff } from "./createRecipe";
import { RecipeSchema, sanitizeRecipe, type ScannedRecipe } from "./schema";
import { recipeToText } from "./share";
import { recordUsage } from "./usage";

/**
 * "Perfect it": the cook says what they'd like to be different about a recipe; Cardamix,
 * as a chef and food scientist, suggests a few specific changes and why they work. The
 * cook ticks the ones they want and Cardamix writes the new version (a second request),
 * which becomes the next try (tries.ts) once they keep it. If none of the suggestions is
 * what they want, they can reply ("remove the chives, keep the paprika optional") and get
 * new suggestions that follow their reply.
 *
 * Untested ideas are allowed but always marked as experiments; food safety never is one.
 * What Cardamix learns about the cook's taste comes back in `learned` and is shown to them
 * and kept in "What you like" (palate.ts), where they can remove it (docs/DECISIONS.md).
 */
export const SuggestionsSchema = z.object({
  read: z.string().describe("1–2 plain sentences: what most likely causes what the cook describes (which ingredient, ratio, technique, heat or timing)."),
  suggestions: z
    .array(
      z.object({
        title: z.string().describe('A short name for the change, e.g. "Brine the chicken first".'),
        what_to_do: z.string().describe("1–3 sentences: exactly what to change, with amounts, times, temperatures and which step."),
        why: z.string().describe("2–3 plain sentences: the chef's reasoning and the food science behind it."),
        kind: z
          .enum(["proven", "experiment"])
          .describe('"proven" for established technique and food science; "experiment" for an untested idea reasoned from food science.'),
      }),
    )
    .describe("2–4 changes, the most likely to help first. At most one experiment."),
  learned: z
    .array(z.string())
    .describe(
      'Up to 2 short notes about this cook\'s taste that their request or history clearly shows and "What I like" doesn\'t already say, e.g. "Likes a crisp crust". Only about food and cooking. Empty if nothing new.',
    ),
  safety: z.string().nullable().describe("If what the cook asked for would be unsafe, say why and the safe way to get what they want; otherwise null."),
});
export type Suggestions = z.infer<typeof SuggestionsSchema>;
export type Suggestion = Suggestions["suggestions"][number];

const SAFETY = `Food safety is never an experiment. Safe internal temperatures (e.g. chicken 165°F / 74°C, ground meat 160°F / 71°C, whole cuts of pork, beef and lamb 145°F / 63°C with a rest, fish 145°F / 63°C), handling raw or undercooked eggs, meat and fish, cooling and storing, canning and preserving, fermenting and curing, and allergens always follow established guidance from food-safety authorities. An experiment must stay inside it.`;

const SUGGEST_SYSTEM = `You are a world-class chef and food scientist helping a home cook perfect one of their recipes. They tell you what they'd like to be different; you work out why it happens and how to fix it.

- Diagnose first, like a chef tasting the dish: which ingredient, ratio, technique, heat level or timing most likely causes what the cook describes. Put that in read.
- Then suggest 2–4 specific changes that address it, the most likely to help first. Each one concrete: exact amounts, times, temperatures and which step changes. Prefer the smallest change that fixes it; keep the dish recognisably itself.
- Explain why each works: the chef's reasoning and the food science (browning, emulsions, gluten, starch, protein coagulation, salt and osmosis, acidity, carryover heat, moisture and evaporation…), in plain language.
- Established technique and food science are "proven". You may also offer at most one idea beyond what's established: an untested combination or technique a curious chef might try, reasoned from food science. Mark it "experiment" and say honestly in why what's uncertain about it. Never present an experiment as established fact, and never invent studies, sources, names or numbers.
- ${SAFETY} If the cook asks for something unsafe, explain in safety and suggest a safe way to get what they want.
- Learn from the earlier tries: they show what was already changed and how it was rated. Don't suggest again what didn't help; build on what did.
- Respect the cook: never use anything they avoid. Equipment: what most kitchens have, plus any devices listed under "My kitchen also has"; never one that isn't listed. "What I like" and the recipes they loved or didn't are a guide to their taste, not a rule.
- learned: up to 2 short notes about this cook's taste that the request or history clearly shows, only about food and cooking (never health, religion or other personal matters), and not already in "What I like". Empty if nothing new is clear.
- The cook may be replying to your earlier suggestions. Then their reply is what counts: suggest the changes they ask for, in the way they ask (for example removing an ingredient, or keeping one as optional), as long as it's safe. Don't offer again what they turned down. If what they ask for affects the dish, say how in read.
- If the request isn't about the recipe, or there's nothing to improve, say so in read and return no suggestions.`;

const APPLY_SYSTEM = `You are a world-class chef updating a home cook's recipe with the changes they chose. Apply exactly those changes and nothing else.

- Keep everything else as it is: the same ingredients in the same order with the same amounts and names, and the same wording for steps the changes don't touch.
- Never add anything the cook avoids, even as a garnish. If a chosen change needs one, use a good substitute instead.
- To make an ingredient optional, keep it in the list and put the word "optional" in its preparation (e.g. "optional, for dusting"); in the steps, say it's optional where it's used.
- Make the recipe add up: add any new ingredient to the list, remove one that's no longer used, update amounts in the steps to match, and update the time if the changes change it.
- Write any new or changed step clearly, one main action each, with what to look for (doneness cues, temperatures).
- ${SAFETY}
- Each step is a list of segments whose texts, joined in order, read as the step. Whenever a step adds or uses an ingredient, put the words naming it in their own segment with that ingredient's ingredient_index and the amount used in that step.
- notes: null. tags: as given. warnings: empty unless something genuinely needs the cook's attention.`;

/** One earlier exchange in the conversation: what the cook said and what Cardamix suggested. */
export interface PerfectRound {
  request: string;
  s: Suggestions;
}

/** How many earlier exchanges are sent with a reply: the first (the cook's goal) and the most recent ones. */
export const MAX_EARLIER = 4;

/** The exchanges that are sent: the first one always, then the most recent. */
export function keptRounds(earlier: PerfectRound[]): PerfectRound[] {
  return earlier.length <= MAX_EARLIER ? earlier : [earlier[0], ...earlier.slice(-(MAX_EARLIER - 1))];
}

export interface PerfectInput {
  /** What the cook wants, or their reply to the earlier suggestions. */
  request: string;
  /** Earlier exchanges, oldest first, when this is a reply. */
  earlier?: PerfectRound[];
  recipe: ScannedRecipe;
  /** Earlier tries in a few words each (tries.ts triesForAi). */
  tries: string[];
  /** "What you like" (palate.ts). */
  likes: string[];
  /** Titles of recipes the cook rated highly or said they'd make again, and ones they didn't like. */
  loved: string[];
  disliked: string[];
  avoid: string[];
  devices: string[];
}

function conversation(earlier: PerfectRound[]): string {
  return [
    "Our conversation so far:",
    ...keptRounds(earlier).flatMap((r) => [
      `Me: ${r.request.trim()}`,
      `You: ${r.s.read}`,
      r.s.safety ? `You warned (food safety): ${r.s.safety}` : "",
      ...r.s.suggestions.map((x) => `- You suggested "${x.title}": ${x.what_to_do}`),
    ]),
  ]
    .filter(Boolean)
    .join("\n");
}

/** Everything the cook asked for, in order: what the new version is written from and what the try is called. */
export function wholeRequest(earlier: PerfectRound[], request: string): string {
  return [...keptRounds(earlier).map((r) => r.request.trim()), request.trim()].join("; then: ");
}

/** What the try is called in Your tries: what was asked, shortened if need be so the changes made always fit (notes are cut at 500). */
export function tryNote(earlier: PerfectRound[], request: string, chosen: Suggestion[], max = 500): string {
  const changes = ` → ${chosen.map((s) => s.title).join("; ")}`;
  const asked = wholeRequest(earlier, request);
  const room = Math.max(40, max - changes.length);
  return (asked.length > room ? `${asked.slice(0, room - 1).trimEnd()}…` : asked) + changes;
}

export function perfectPrompt(i: PerfectInput): string {
  const earlier = i.earlier ?? [];
  return [
    earlier.length ? conversation(earlier) : "",
    earlier.length ? `My reply to your suggestions: ${i.request.trim()}` : `What I'd like to be different: ${i.request.trim()}`,
    "",
    "The recipe now:",
    recipeToText(i.recipe, 1),
    "",
    i.tries.length ? `Earlier tries, oldest first:\n${i.tries.join("\n")}` : "",
    i.likes.length ? `What I like: ${i.likes.join("; ")}` : "",
    i.loved.length ? `Recipes I loved: ${i.loved.slice(0, 10).join("; ")}` : "",
    i.disliked.length ? `Recipes I didn't like: ${i.disliked.slice(0, 10).join("; ")}` : "",
    i.avoid.length ? `I avoid: ${i.avoid.join(", ")}` : "",
    i.devices.length ? `My kitchen also has: ${i.devices.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

export function applyPrompt(recipe: ScannedRecipe, request: string, chosen: Suggestion[], avoid: string[] = []): string {
  const list = recipe.ingredients.map((ing, i) => `[${i}] ${[ing.quantity, ing.unit, ing.name, ing.preparation].filter(Boolean).join(" ")}`);
  return [
    `What I wanted to be different: ${request.trim()}`,
    "",
    "The changes to make:",
    ...chosen.map((s, i) => `${i + 1}. ${s.title}: ${s.what_to_do}`),
    "",
    avoid.length ? `I avoid: ${avoid.join(", ")}\n` : "",
    "Ingredients now (numbered):",
    ...list,
    "",
    "The recipe now:",
    recipeToText(recipe, 1),
  ].join("\n");
}

/** Keep suggestions that say something, at most 4, at most one experiment. */
export function cleanSuggestions(s: Suggestions): Suggestions {
  let experiments = 0;
  const suggestions = s.suggestions
    .filter((x) => x.title.trim() && x.what_to_do.trim())
    .filter((x) => x.kind !== "experiment" || experiments++ === 0)
    .slice(0, 4);
  return { ...s, suggestions, learned: s.learned.map((l) => l.trim()).filter(Boolean).slice(0, 2), safety: s.safety?.trim() || null };
}

export async function suggestImprovements(apiKey: string, input: PerfectInput): Promise<Suggestions> {
  const client = await makeClient(apiKey, "perfect");
  const m = createModel();
  let response;
  try {
    response = await client.beta.messages.parse({
      ...requestOptions(m),
      max_tokens: 8000,
      output_config: { effort: "medium", format: betaZodOutputFormat(SuggestionsSchema) },
      system: SUGGEST_SYSTEM,
      messages: [{ role: "user", content: perfectPrompt(input) }],
    });
  } catch (err) {
    throw new ScanError(describeApiError(err));
  }
  recordUsage("perfect", m.id, response.usage);
  if (response.stop_reason === "refusal") throw new ScanError("Cardamix couldn't help with that one. Try asking a different way.");
  if (!response.parsed_output) throw new ScanError("Cardamix couldn't read the answer. Please try again.");
  return cleanSuggestions(response.parsed_output);
}

/** The recipe with the chosen changes made. Its title, notes and labels stay the cook's. */
export async function applyImprovements(apiKey: string, recipe: ScannedRecipe, request: string, chosen: Suggestion[], avoid: string[]): Promise<ScannedRecipe> {
  const client = await makeClient(apiKey, "perfect");
  const m = createModel();
  let response;
  try {
    response = await client.beta.messages.parse({
      ...requestOptions(m),
      max_tokens: 16000,
      output_config: { effort: "medium", format: betaZodOutputFormat(RecipeSchema) },
      system: APPLY_SYSTEM,
      messages: [{ role: "user", content: applyPrompt(recipe, request, chosen, avoid) }],
    });
  } catch (err) {
    throw new ScanError(cutOff(err) ? "The new version came back incomplete. Please try again, or choose fewer changes." : describeApiError(err));
  }
  recordUsage("perfect", m.id, response.usage);
  if (response.stop_reason === "refusal") throw new ScanError("Cardamix couldn't make those changes. Try different ones.");
  if (response.stop_reason === "max_tokens") throw new ScanError("The new version came back incomplete. Please try again.");
  const out = response.parsed_output;
  if (!out || out.ingredients.length === 0 || out.steps.length === 0) throw new ScanError("Cardamix couldn't make the new version. Please try again.");
  const clean = sanitizeRecipe(out);
  return { ...clean, title: recipe.title, notes: recipe.notes, tags: recipe.tags, warnings: clean.warnings.slice(0, 3) };
}
