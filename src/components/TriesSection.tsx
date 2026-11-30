import { useState } from "react";
import type { SavedRecipe } from "../lib/schema";
import { allTries, changeSummary, restoreTry, sameContent, type NumberedTry } from "../lib/tries";
import TryChanges from "./TryChanges";

const day = (at: number) => new Date(at).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });

function label(t: NumberedTry): string {
  if (t.how === "start") return "Where it started";
  if (t.note) return t.how === "perfect" ? `Perfect it: ${t.note}` : t.note;
  return t.how === "edit" ? "Edited" : "Changed";
}

function rated(t: NumberedTry): string {
  return [t.rating ? `${t.rating}★` : "", t.makeAgain === true ? "would make again" : t.makeAgain === false ? "wouldn't make again" : ""]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The recipe's tries, newest first: where it started, each change and why, how each
 * was rated, what changed from the try before, and going back to an earlier one.
 */
export default function TriesSection({ recipe, onSaved }: { recipe: SavedRecipe; onSaved: (r: SavedRecipe) => Promise<void> }) {
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState("");
  const list = allTries(recipe);
  if (list.length < 2) return null;
  async function goBack(index: number) {
    setError("");
    try {
      await onSaved(restoreTry(recipe, index));
    } catch (e) {
      setError(`Couldn't go back: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return (
    <>
    {error && <div className="callout error small">{error}</div>}
    <ol className="tries" reversed>
      {[...list].reverse().map((t) => {
        const before = list[t.n - 2];
        const shown = open === t.n;
        return (
          <li key={t.n} className={t.current ? "try current" : "try"}>
            <div className="try-head">
              <strong>
                Try {t.n}
                {t.current ? " (now)" : ""}
              </strong>{" "}
              <span className="muted small">{day(t.at)}</span>
            </div>
            <div className="small">{label(t)}</div>
            {rated(t) && <div className="small muted">{rated(t)}</div>}
            {t.current && !t.rating && t.how === "perfect" && <div className="small muted">Rate it in My notes after you cook it.</div>}
            <div className="button-row">
              {before && (
                <button className="link-btn small" aria-expanded={shown} onClick={() => setOpen(shown ? null : t.n)}>
                  {shown ? "Hide changes" : changeSummary(before.recipe, t.recipe)}
                </button>
              )}
              {!t.current && !sameContent(t.recipe, recipe) && (
                <button className="link-btn small" onClick={() => void goBack(t.n - 1)}>
                  Go back to this try
                </button>
              )}
            </div>
            {shown && before && <TryChanges before={before.recipe} after={t.recipe} />}
          </li>
        );
      })}
    </ol>
    </>
  );
}
