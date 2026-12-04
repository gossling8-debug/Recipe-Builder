import { feature } from "../lib/features";
import { servingsCount } from "../lib/autoPlan";
import { loadProgress } from "../lib/progress";
import { useRef, useState } from "react";
import { compressPhoto } from "../lib/image";
import { addLeftover, eatByLabel, useLeftovers } from "../lib/leftovers";
import { href } from "../lib/route";
import Icon from "./Icon";
import TastesRow from "./TastesRow";
import DishPhotoButtons, { photoAskSkipped, skipPhotoAsk } from "./DishPhotoButtons";
import { agoText, clearMade, lastMade, madeDays, madeToday, markMade } from "../lib/made";
import { undoMadeOnDay } from "../lib/madeOn";
import { forgetUsesFor } from "../lib/pantryUse";
import { dayKey, noonOf } from "../lib/week";
import MarkMadePanel from "./MarkMadePanel";
import type { SavedRecipe } from "../lib/schema";

/** "Last made 2 weeks ago · 4 times", "Made it today", and the cook's own notes. */
export default function MyNotes({
  recipe,
  onSaved,
  onMarkedMade,
  hideRating,
  onDelete,
}: {
  recipe: SavedRecipe;
  /** On a cookbook recipe, the cookbook's rating is shown instead. */
  hideRating?: boolean;
  onSaved: (r: SavedRecipe) => Promise<void>;
  /** After "Made it today" (e.g. to put a doubled batch's extra half in the freezer). */
  onMarkedMade?: () => void;
  /** Deletes the recipe (already asked here, so no second question). */
  onDelete?: () => void;
}) {
  const [askDelete, setAskDelete] = useState(false);
  const [text, setText] = useState(recipe.myNotes ?? "");
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  // "Made it on another day…": the day picked (a day key), then what changed.
  const [otherDay, setOtherDay] = useState<string | null>(null);
  const [madeNote, setMadeNote] = useState("");
  const [askServings, setAskServings] = useState(true); // "Skip" hides it until next time
  const [otherServings, setOtherServings] = useState("");
  const [changingServings, setChangingServings] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [askSkipped, setAskSkipped] = useState(() => photoAskSkipped(recipe.id));
  const cameraInput = useRef<HTMLInputElement>(null);
  const libraryInput = useRef<HTMLInputElement>(null);
  // The recipe page lets go of "keep the screen on" while the camera is open.
  const openPicker = (input: HTMLInputElement | null) => {
    window.dispatchEvent(new Event("camera-opening"));
    // If the picker is cancelled there's no change event; coming back to the page resumes it.
    window.addEventListener("focus", () => setTimeout(() => window.dispatchEvent(new Event("camera-closed")), 500), { once: true });
    input?.click();
  };

  async function addPhoto(file: File | undefined) {
    window.dispatchEvent(new Event("camera-closed"));
    if (!file) return;
    setPhotoError("");
    try {
      // Small enough to keep many on the phone and to sync, big enough for a nice thumbnail.
      await onSaved({ ...recipe, dishPhoto: await compressPhoto(file, 1000, 0.75) });
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : String(e));
    }
  }
  const leftover = useLeftovers().find((l) => l.id === recipe.id);
  const days = madeDays(recipe);
  const last = lastMade(recipe);
  const today = madeToday(recipe);

  async function saveNotes() {
    const clean = text.trim();
    setEditing(false);
    if (clean === (recipe.myNotes ?? "")) return;
    await onSaved({ ...recipe, myNotes: clean || undefined });
  }

  return (
    <section className="my-notes">
      <h2 className="h3">My notes</h2>
      <p className="small made-line">
        {last === undefined ? (
          <span className="muted">Not made yet.</span>
        ) : (
          <span>
            Last made <strong>{agoText(last)}</strong>
            {days.length > 1 && <span className="muted"> · made {days.length} times</span>}
          </span>
        )}{" "}
        {!today && (
          <button className="btn made-btn" onClick={() => onSaved(markMade(recipe)).then(() => onMarkedMade?.())}>
            <Icon name="check" size={16} /> Made it today
          </button>
        )}
        {otherDay === null && (
          <button className="link-btn small" onClick={() => (setOtherDay(""), setMadeNote(""))}>
            Made it on another day…
          </button>
        )}
        {last !== undefined && (
          <button className="link-btn small" onClick={() => setShowHistory((v) => !v)}>
            {showHistory ? "Done" : "History"}
          </button>
        )}
      </p>
      {otherDay !== null && (
        <div className="made-other-day">
          <label className="field small">
            <span>Which day did you make it?</span>
            <input
              type="date"
              className="text-input"
              max={dayKey(new Date())}
              min={dayKey(new Date(Date.now() - 60 * 86_400_000))}
              value={otherDay}
              onChange={(e) => setOtherDay(e.target.value)}
            />
          </label>
          {otherDay ? (
            <MarkMadePanel
              key={otherDay}
              recipe={recipe}
              at={noonOf(otherDay)}
              scale={loadProgress(recipe.id).scale}
              save={onSaved}
              onDone={(message) => {
                setOtherDay(null);
                setMadeNote(message);
              }}
              onCancel={() => setOtherDay(null)}
            />
          ) : (
            <button className="link-btn small" onClick={() => setOtherDay(null)}>
              Cancel
            </button>
          )}
        </div>
      )}
      {madeNote && <p className="small muted made-note" role="status">{madeNote}</p>}
      {(changingServings || (today && askServings && recipe.myServings === undefined)) && (() => {
        // Ask once it's been made, even when the card lists servings — cards are often
        // generous, and leftovers, cost and nutrition should follow what you really eat.
        const scale = loadProgress(recipe.id).scale;
        const card = servingsCount(recipe.servings);
        const cardNow = card === null ? null : Math.round(card * scale);
        const choices = [...new Set([2, 4, 6, 8, ...(cardNow ? [cardNow] : [])])].sort((a, b) => a - b);
        const save = (n: number) => {
          if (!(n > 0)) return;
          setChangingServings(false);
          void onSaved({ ...recipe, myServings: Math.max(1, Math.round(n / scale)) }); // at the recipe's usual size
        };
        return (
          <div className="plan-card servings-ask">
            <p className="small">
              <strong>{cardNow ? `The card says ${cardNow} — how many servings did it really make?` : "How many servings did this make?"}</strong>
              {scale !== 1 && <span className="muted"> (at ×{scale === 0.5 ? "½" : scale === 1.5 ? "1½" : scale})</span>}
            </p>
            <div className="day-chips">
              {choices.map((n) => (
                <button key={n} className={recipe.myServings !== undefined && Math.round(recipe.myServings * scale) === n ? "tag on" : "tag"} onClick={() => save(n)}>
                  {n}
                  {n === cardNow && <span className="muted"> (card)</span>}
                </button>
              ))}
              <input
                className="text-input servings-other"
                inputMode="numeric"
                placeholder="Other"
                aria-label="Other number of servings"
                value={otherServings}
                onChange={(e) => setOtherServings(e.target.value.replace(/[^0-9]/g, ""))}
                onKeyDown={(e) => e.key === "Enter" && save(Number(otherServings))}
              />
              {otherServings && (
                <button className="btn" onClick={() => save(Number(otherServings))}>
                  Save
                </button>
              )}
            </div>
            <button
              className="link-btn small"
              onClick={() => {
                setAskServings(false);
                setChangingServings(false);
              }}
            >
              {changingServings ? "Cancel" : "Skip"}
            </button>
            <p className="muted small">Used for leftover nights in Fill my week, and cost and nutrition per serving. The card's own number stays as printed.</p>
          </div>
        );
      })()}
      {today && !recipe.dishPhoto && !askSkipped && (
        // Just made it: ask for a photo of how it turned out (and a rating, if it has none).
        <div className="plan-card turned-out">
          <p className="small">
            <strong>How did it turn out?</strong> Add a photo: it becomes this recipe's picture in your list.
          </p>
          {!hideRating && !recipe.rating && (
            <div className="rating-row" role="group" aria-label="Rate it">
              <span className="small muted">Rate it</span>
              <span className="stars">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} className="star-pick" aria-label={`${n} ${n === 1 ? "star" : "stars"}`} onClick={() => onSaved({ ...recipe, rating: n })}>
                    <Icon name="star" size={24} />
                  </button>
                ))}
              </span>
            </div>
          )}
          <DishPhotoButtons primary onPhoto={(p) => onSaved({ ...recipe, dishPhoto: p })} />
          <button
            className="link-btn small"
            onClick={() => {
              skipPhotoAsk(recipe.id);
              setAskSkipped(true);
            }}
          >
            Not now
          </button>
        </div>
      )}
      {!changingServings && !(today && askServings && recipe.myServings === undefined) && (
        // Always reachable, not just right after making it.
        <p className="small made-line">
          {recipe.myServings !== undefined ? (
            <span>
              Makes about <strong>{recipe.myServings}</strong> {recipe.myServings === 1 ? "serving" : "servings"} for you
            </span>
          ) : (
            <span className="muted">Servings for you: not set</span>
          )}
          <button className="link-btn small" onClick={() => setChangingServings(true)}>
            {recipe.myServings !== undefined ? "Change" : "Set"}
          </button>
        </p>
      )}
      {showHistory && last !== undefined && (
        <div className="plan-card made-history">
          <ul>
            {[...days].reverse().map((d) => (
              <li key={d}>
                <span>{new Date(d).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</span>
                <button
                  className="link-btn small"
                  onClick={async () => {
                    // Anything Cardamix took from the pantry for that day goes back (once it's saved).
                    try {
                      const { putBack } = await undoMadeOnDay(recipe, d, onSaved);
                      setMadeNote(putBack.length ? `Put back in the pantry: ${putBack.join(", ")}` : "");
                    } catch (e) {
                      setMadeNote(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`);
                    }
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <button
            className="btn"
            onClick={() => {
              if (!confirm("Clear the whole history? This recipe will show as not made yet, and saved cooking times are forgotten.")) return;
              setShowHistory(false);
              // Nothing left to undo, so forget what its meals took from the pantry.
              void onSaved(clearMade(recipe)).then(() => forgetUsesFor(recipe.id));
            }}
          >
            <Icon name="reset" size={18} /> Clear all — mark as not made
          </button>
          <p className="muted small">Removing a day also forgets the cooking time saved that day (used to plan meal times).</p>
        </div>
      )}

      <p className="small made-line">
        {leftover && feature("pantry") ? (
          <span>
            Leftovers · <a href={href({ name: "pantry" })}>{eatByLabel(leftover)}</a>
          </span>
        ) : (
          last !== undefined && feature("pantry") && (
            <button className="btn made-btn" onClick={() => addLeftover(recipe.id, recipe.title)}>
              <Icon name="jar" size={16} /> I have leftovers
            </button>
          )
        )}
      </p>
      {!hideRating && <div className="rating-row" role="group" aria-label="Your rating">
        <span className="small muted">Your rating</span>
        <span className="stars">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              className={n <= (recipe.rating ?? 0) ? "star-pick on" : "star-pick"}
              aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
              aria-pressed={recipe.rating === n}
              // Tapping the current rating again clears it.
              onClick={() => onSaved({ ...recipe, rating: recipe.rating === n ? undefined : n })}
            >
              <Icon name="star" size={24} filled={n <= (recipe.rating ?? 0)} />
            </button>
          ))}
        </span>
      </div>}
      <div className="make-again" role="group" aria-label="Would you make it again?">
        {(
          [
            [true, "Would make again"],
            [false, "Wouldn't make again"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={label}
            className={recipe.makeAgain === v ? "tag on" : "tag"}
            aria-pressed={recipe.makeAgain === v}
            onClick={() => {
              const next = recipe.makeAgain === v ? undefined : v;
              void onSaved({ ...recipe, makeAgain: next });
              if (next === false && onDelete) setAskDelete(true);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {feature("tastes") && <TastesRow recipe={recipe} onSaved={onSaved} />}
      {askDelete && (
        <div className="sheet-backdrop" onClick={() => setAskDelete(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Delete this recipe?" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-title">Delete “{recipe.title}”?</div>
            <p className="muted small sheet-note">You marked it as one you wouldn't make again.</p>
            <button className="sheet-item danger" onClick={() => (setAskDelete(false), onDelete?.())}>
              <Icon name="trash" size={20} /> Delete recipe
            </button>
            <button className="sheet-item sheet-cancel" onClick={() => setAskDelete(false)}>
              Keep it
            </button>
          </div>
        </div>
      )}

      <div className="dish-photo-row">
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (addPhoto(e.target.files?.[0]), (e.target.value = ""))} />
        <input ref={libraryInput} type="file" accept="image/*" hidden onChange={(e) => (addPhoto(e.target.files?.[0]), (e.target.value = ""))} />
        {recipe.dishPhoto ? (
          <span className="small">
            <Icon name="camera" size={16} /> Photo added (tap it by the title) ·{" "}
            <button className="link-btn small" onClick={() => openPicker(cameraInput.current)}>
              Retake
            </button>{" "}
            ·{" "}
            <button className="link-btn small" onClick={() => openPicker(libraryInput.current)}>
              Choose another
            </button>{" "}
            ·{" "}
            <button className="link-btn small" onClick={() => onSaved({ ...recipe, dishPhoto: undefined })}>
              Remove
            </button>
          </span>
        ) : (
          <DishPhotoButtons onPhoto={(p) => onSaved({ ...recipe, dishPhoto: p })} />
        )}
        {photoError && <div className="callout error small">{photoError}</div>}
      </div>

      {editing ? (
        <>
          <textarea
            className="text-input notes-input"
            autoFocus
            rows={4}
            placeholder="e.g. Used half the sugar — still sweet enough. Kids loved it."
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="My notes"
          />
          <div className="button-row">
            <button
              className="btn"
              onClick={() => {
                setText(recipe.myNotes ?? "");
                setEditing(false);
              }}
            >
              Cancel
            </button>
            <button className="btn primary" onClick={saveNotes}>
              Save notes
            </button>
          </div>
        </>
      ) : recipe.myNotes ? (
        <>
          <p className="notes my-notes-text">{recipe.myNotes}</p>
          <button className="link-btn small" onClick={() => setEditing(true)}>
            Edit notes
          </button>
        </>
      ) : (
        <button className="btn" onClick={() => setEditing(true)}>
          <Icon name="edit" size={18} /> Add a note
        </button>
      )}
    </section>
  );
}
