import { useState } from "react";
import { feature } from "../lib/features";
import { madeThatDay } from "../lib/made";
import { markMadeOnDay, pantryPreview } from "../lib/madeOn";
import type { SavedRecipe } from "../lib/schema";

/**
 * "I made it" for an earlier day: what it would take out of the pantry (ticked, can be
 * unticked if the pantry was already fixed by hand), then mark it made that day.
 */
export default function MarkMadePanel({
  recipe,
  at,
  scale,
  save,
  onDone,
  onCancel,
}: {
  recipe: SavedRecipe;
  /** A time on the day it was made. */
  at: number;
  scale: number;
  /** Saves the recipe (throws if it can't). The pantry is changed only after it worked. */
  save: (r: SavedRecipe) => Promise<void>;
  /** Saved: what to tell the cook. */
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [preview] = useState(() => (feature("pantry") ? pantryPreview(recipe, scale) : []));
  const [take, setTake] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const day = new Date(at).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });

  async function markIt() {
    setBusy(true);
    setError("");
    try {
      const { changes } = await markMadeOnDay(recipe, at, { takeFromPantry: take && preview.length > 0, scale }, save);
      onDone(`Marked as made on ${day}${changes.length ? ` · Pantry: ${changes.map((c) => `${c.name} ${c.left}`).join("; ")}` : ""}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  if (madeThatDay(recipe, at))
    return (
      <div className="plan-card mark-made">
        <p className="small">Already marked as made on {day}.</p>
        <button className="btn" onClick={onCancel}>
          OK
        </button>
      </div>
    );
  if (at >= new Date(new Date().setHours(24, 0, 0, 0)).getTime())
    return (
      <div className="plan-card mark-made">
        <p className="small">That day hasn't come yet.</p>
        <button className="btn" onClick={onCancel}>
          OK
        </button>
      </div>
    );

  return (
    <div className="plan-card mark-made">
      <p className="small">
        <strong>Made it on {day}</strong>
      </p>
      {preview.length > 0 && (
        <>
          <label className="check-line small">
            <input type="checkbox" checked={take} onChange={(e) => setTake(e.target.checked)} />
            <span>Also take what it used out of my pantry</span>
          </label>
          <ul className="pantry-preview small" aria-label="What would change in the pantry">
            {preview.map((c) => (
              <li key={c.name}>
                {c.name} → {c.left}
              </li>
            ))}
          </ul>
          <p className="muted small">Untick if you've already fixed these by hand.</p>
        </>
      )}
      {error && <div className="callout error small">{error}</div>}
      <div className="button-row">
        <button className="btn primary" onClick={markIt} disabled={busy}>
          Mark as made
        </button>
        <button className="btn" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </div>
  );
}
