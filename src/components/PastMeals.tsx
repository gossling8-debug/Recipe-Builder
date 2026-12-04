import { useEffect, useState } from "react";
import { saveRecipe } from "../lib/db";
import { madeThatDay } from "../lib/made";
import { undoMadeOnDay } from "../lib/madeOn";
import { href } from "../lib/route";
import type { SavedRecipe } from "../lib/schema";
import { movePastMeal, noonOf, recentPast, removePastMeal, upcomingDays } from "../lib/week";
import Fold from "./Fold";
import MarkMadePanel from "./MarkMadePanel";

const dayName = (key: string) => {
  const at = new Date(noonOf(key));
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const name = at.toDateString() === yesterday.toDateString() ? "Yesterday" : at.toLocaleDateString([], { weekday: "long" });
  return `${name} · ${at.toLocaleDateString([], { month: "short", day: "numeric" })}`;
};

/**
 * "Earlier this week": the last 7 days' planned meals, to fix what wasn't marked. Made it
 * (that day, and the pantry if wanted), didn't make it (move it ahead or take it off), or
 * undo a "made" marked by mistake (puts back what Cardamix took from the pantry).
 */
export default function PastMeals({
  recipes,
  onRecipeSaved,
  onMessage,
}: {
  recipes: SavedRecipe[];
  onRecipeSaved: (r: SavedRecipe) => void;
  onMessage: (m: string) => void;
}) {
  const [past, setPast] = useState(() => recentPast());
  const [open, setOpen] = useState<{ key: string; index: number; mode: "made" | "move" } | null>(null);
  useEffect(() => {
    const on = () => setPast(recentPast());
    window.addEventListener("week-changed", on);
    window.addEventListener("state-synced", on);
    return () => {
      window.removeEventListener("week-changed", on);
      window.removeEventListener("state-synced", on);
    };
  }, []);
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const meals = past.flatMap((d) => d.meals.map((m, index) => ({ day: d.key, index, meal: m, recipe: byId.get(m.id) })));
  const unmarked = meals.filter((x) => x.recipe && !x.meal.leftover && !madeThatDay(x.recipe, noonOf(x.day))).length;
  if (!meals.length) return null;

  async function save(r: SavedRecipe) {
    await saveRecipe(r);
    onRecipeSaved(r);
  }
  const done = (message: string) => {
    setOpen(null);
    onMessage(message);
  };

  return (
    <Fold title="Earlier this week" summary={unmarked ? `${unmarked} not marked as made` : "All marked"} className="fold-single past-meals">
      <p className="muted small">Fix meals from the last 7 days: mark what you made, or move what you didn't.</p>
      {past.map((d) => (
        <section key={d.key} className="past-day" aria-label={dayName(d.key)}>
          <h2 className="h4">{dayName(d.key)}</h2>
          <ul>
            {d.meals.map((m, index) => {
              const r = byId.get(m.id);
              const made = !!r && madeThatDay(r, noonOf(d.key));
              const here = open?.key === d.key && open.index === index;
              return (
                <li key={`${m.id}-${index}`} className="past-meal">
                  <div>
                    {r ? <a href={href({ name: "recipe", id: r.id })}>{r.title}</a> : <span className="muted">(deleted recipe)</span>}{" "}
                    <span className={made ? "past-status made" : "past-status muted"}>{m.leftover ? "· leftovers" : made ? "· Made ✓" : "· Not marked"}</span>
                  </div>
                  {r && !m.leftover && !here && (
                    <div className="button-row">
                      {made ? (
                        <button
                          className="link-btn small"
                          onClick={async () => {
                            try {
                              const { putBack } = await undoMadeOnDay(r, noonOf(d.key), save);
                              done(`No longer marked as made${putBack.length ? ` · Put back in the pantry: ${putBack.join(", ")}` : ""}`);
                            } catch (e) {
                              onMessage(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`);
                            }
                          }}
                        >
                          Undo “made”
                        </button>
                      ) : (
                        <>
                          <button className="link-btn small" onClick={() => setOpen({ key: d.key, index, mode: "made" })}>
                            I made it
                          </button>
                          <button className="link-btn small" onClick={() => setOpen({ key: d.key, index, mode: "move" })}>
                            Didn't make it
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  {r && here && open.mode === "made" && (
                    <MarkMadePanel recipe={r} at={noonOf(d.key)} scale={m.scale} save={save} onDone={done} onCancel={() => setOpen(null)} />
                  )}
                  {here && open.mode === "move" && (
                    <div className="plan-card">
                      <p className="small">Move it to:</p>
                      <div className="day-chips">
                        {upcomingDays(7).map((u) => (
                          <button
                            key={u.key}
                            className="tag"
                            onClick={() => {
                              movePastMeal(d.key, index, u.key);
                              setOpen(null);
                              onMessage(`Moved to ${u.name}`);
                            }}
                          >
                            {u.name}
                          </button>
                        ))}
                      </div>
                      <div className="button-row">
                        <button
                          className="link-btn small"
                          onClick={() => {
                            removePastMeal(d.key, index);
                            setOpen(null);
                            onMessage("Taken off the plan");
                          }}
                        >
                          Just take it off the plan
                        </button>
                        <button className="link-btn small" onClick={() => setOpen(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </Fold>
  );
}
