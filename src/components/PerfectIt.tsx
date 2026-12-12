import { useState } from "react";
import { ALLERGEN_GROUPS, isActive, loadAvoid } from "../lib/avoid";
import { listRecipes } from "../lib/db";
import { kitchenLabels } from "../lib/kitchen";
import { addLikings, palateLines, removeLiking, type Liking } from "../lib/palate";
import type { Suggestion, Suggestions } from "../lib/perfect";
import { href } from "../lib/route";
import type { SavedRecipe, ScannedRecipe } from "../lib/schema";
import { aiReady, getApiKey } from "../lib/settings";
import { applySwaps } from "../lib/swaps";
import { recordTry, triesForAi } from "../lib/tries";
import LogoLoader from "./LogoLoader";
import TryChanges from "./TryChanges";
import { lazyPart } from "../lib/lazyScreen";
// Loaded on a tap; fetched in the background so an update can't break the button (lazyScreen.ts).
const loadPerfect = lazyPart(() => import("../lib/perfect"));

const avoidLabels = () => {
  const avoid = loadAvoid();
  return isActive(avoid) ? [...avoid.groups.map((g) => ALLERGEN_GROUPS[g]?.label ?? g), ...avoid.custom] : [];
};

/**
 * "Perfect it": say what's off, get a chef's and food scientist's suggestions, tick the
 * ones to try, and keep the new version as the next try (lib/perfect.ts, lib/tries.ts).
 */
export default function PerfectIt({ recipe, onSaved }: { recipe: SavedRecipe; onSaved: (r: SavedRecipe) => Promise<void> }) {
  // The recipe as the cook makes it: with the substitutes they chose (e.g. for foods they avoid)
  // built in, so a new version never quietly brings back what they swapped out.
  const asCooked = applySwaps(recipe);
  const [request, setRequest] = useState("");
  const [busy, setBusy] = useState<"" | "suggest" | "apply">("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ request: string; s: Suggestions } | null>(null);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [learned, setLearned] = useState<Liking[]>([]);
  const [draft, setDraft] = useState<ScannedRecipe | null>(null);

  async function suggest() {
    const wish = request.trim();
    if (!wish) return;
    setBusy("suggest");
    setError("");
    setDraft(null);
    try {
      const all = await listRecipes().catch(() => [] as SavedRecipe[]);
      const others = all.filter((r) => r.id !== recipe.id);
      const { suggestImprovements } = await loadPerfect();
      const s = await suggestImprovements(getApiKey(), {
        request: wish,
        recipe: asCooked,
        tries: triesForAi(recipe),
        likes: palateLines(),
        loved: others.filter((r) => (r.rating ?? 0) >= 4 || r.makeAgain === true).map((r) => r.title),
        disliked: others.filter((r) => (r.rating && r.rating <= 2) || r.makeAgain === false).map((r) => r.title),
        avoid: avoidLabels(),
        devices: kitchenLabels(),
      });
      setResult({ request: wish, s });
      setChosen(new Set(s.suggestions.map((_, i) => i).filter((i) => s.suggestions[i].kind === "proven").slice(0, 1)));
      setLearned(addLikings(s.learned, "cardamix"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy("");
  }

  const picked = (): Suggestion[] => (result ? result.s.suggestions.filter((_, i) => chosen.has(i)) : []);

  async function apply() {
    if (!result || !chosen.size) return;
    setBusy("apply");
    setError("");
    try {
      const { applyImprovements } = await loadPerfect();
      setDraft(await applyImprovements(getApiKey(), asCooked, result.request, picked(), avoidLabels()));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy("");
  }

  async function keep() {
    if (!draft || !result) return;
    const note = `${result.request} → ${picked().map((s) => s.title).join("; ")}`;
    setBusy("apply");
    setError("");
    try {
      // The chosen substitutes are now part of the recipe, so they switch themselves off (swaps.ts).
      await onSaved(recordTry(recipe, { ...recipe, ...draft }, "perfect", note));
    } catch (e) {
      setError(`Couldn't save the new version: ${e instanceof Error ? e.message : String(e)}`);
      setBusy("");
      return;
    }
    setBusy("");
    setDraft(null);
    setResult(null);
    setRequest("");
    setLearned([]);
  }

  if (!aiReady())
    return (
      <p className="muted small">
        Perfect it uses AI. <a href={href({ name: "settings" })}>Set it up in Settings</a>.
      </p>
    );

  return (
    <div className="perfect-it">
      <p className="muted small">Tell Cardamix what you'd like to be different. It suggests changes a chef would make, and the food science behind them.</p>
      <label className="sr-only" htmlFor="perfect-request">
        What would make it better?
      </label>
      <textarea
        id="perfect-request"
        rows={2}
        maxLength={500}
        placeholder="e.g. a bit dry, needs more depth, too sweet"
        value={request}
        onChange={(e) => setRequest(e.target.value)}
      />
      <div className="button-row">
        <button className="btn primary" onClick={suggest} disabled={!!busy || !request.trim()}>
          {busy === "suggest" && <LogoLoader size={22} />}
          {busy === "suggest" ? "Thinking… (about 20–40 seconds)" : "Get suggestions"}
        </button>
      </div>
      {error && <div className="callout error small">{error}</div>}

      {result && (
        <div className="perfect-result">
          <p>{result.s.read}</p>
          {result.s.safety && (
            <div className="callout warn small">
              <strong>Food safety:</strong> {result.s.safety}
            </div>
          )}
          {result.s.suggestions.length > 0 && (
            <fieldset className="perfect-suggestions">
              <legend className="small muted">Tick the changes to try</legend>
              {result.s.suggestions.map((s, i) => (
                <label key={i} className="perfect-suggestion">
                  <input
                    type="checkbox"
                    checked={chosen.has(i)}
                    disabled={!!busy || !!draft}
                    onChange={(e) => {
                      const next = new Set(chosen);
                      if (e.target.checked) next.add(i);
                      else next.delete(i);
                      setChosen(next);
                    }}
                  />
                  <span>
                    <strong>{s.title}</strong>
                    {s.kind === "experiment" && <> <span className="experiment-badge">Untested idea</span></>}
                    <br />
                    {s.what_to_do}
                    <br />
                    <span className="muted small">Why: {s.why}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {learned.length > 0 && (
            <div className="callout small perfect-learned">
              Noted about your taste (in Settings → What you like):
              <ul>
                {learned.map((l) => (
                  <li key={l.text}>
                    {l.text}{" "}
                    <button
                      className="link-btn small"
                      onClick={() => {
                        removeLiking(l.text);
                        setLearned(learned.filter((x) => x !== l));
                      }}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.s.suggestions.length > 0 && !draft && (
            <div className="button-row">
              <button className="btn primary" onClick={apply} disabled={!!busy || !chosen.size}>
                {busy === "apply" && <LogoLoader size={22} />}
                {busy === "apply" ? "Writing the new version… (about 30–60 seconds)" : "Make the new version"}
              </button>
            </div>
          )}
        </div>
      )}

      {draft && (
        <div className="perfect-draft">
          <h3 className="h4">The new version: what changes</h3>
          <TryChanges before={asCooked} after={draft} />
          <p className="muted small">The version you have now stays in Your tries; you can go back to it.</p>
          <div className="button-row">
            <button className="btn primary" onClick={keep} disabled={!!busy}>
              Keep this version
            </button>
            <button className="btn" onClick={() => setDraft(null)} disabled={!!busy}>
              Discard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
