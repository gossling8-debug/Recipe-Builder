import Fold from "./Fold";
import { useEffect, useState } from "react";
import Header from "./Header";
import Icon from "./Icon";
import RecipeView from "./RecipeView";
import RecipeEditor from "./RecipeEditor";
import Substitutes from "./Substitutes";
import CookMode, { clearCookStart, cookStart } from "./CookMode";
import PlanMeal from "./PlanMeal";
import MyNotes from "./MyNotes";
import AddToWeek from "./AddToWeek";
import NutritionSection from "./NutritionSection";
import PerfectIt from "./PerfectIt";
import TriesSection from "./TriesSection";
import { allTries, recordTry } from "../lib/tries";
import { ShareToFamily } from "./Family";
import { PublishToMix } from "./Mix";
import { madeToday, markMade, unmarkMadeToday } from "../lib/made";
import { freezeHalfIfPlanned } from "../lib/leftovers";
import FreezeHalf from "./FreezeHalf";
import ThawNote from "./ThawNote";
import { clearPlan, getPlan } from "../lib/plan";
import { restore, useForRecipe, type PantryItem, type UsedAmounts } from "../lib/pantry";
import { forgetUse, recordUse } from "../lib/pantryUse";
import { dayKey } from "../lib/week";
import { TimerBar, useTimers } from "./Timers";
import { activeSwaps, applySwaps } from "../lib/swaps";
import { loadProgress, saveProgress } from "../lib/progress";
import { deleteWithUndo } from "../lib/undoDelete";
import { getRecipe, listRecipes, newId, saveRecipe } from "../lib/db";
import { family, makeVariant } from "../lib/variants";
import { sameLabels, syncLabelsToCookbooks } from "../lib/family";
import { syncLabelsToMix } from "../lib/mix";
import { cloudState } from "../lib/cloud";
import { takeCookbookOffer } from "../lib/cookbookHint";
import { AddToBooksPrompt } from "./AfterAdd";
import { duplicatesOf, markNotDuplicates, notDuplicates } from "../lib/duplicates";
import { href, navigate } from "../lib/route";
import { recipeToText, shareText } from "../lib/share";
import { recipeLink } from "../lib/link";
import { loadShopping } from "../lib/shopping";
import { useToast } from "./Toast";
import { cleanTags, warningsKey, type SavedRecipe } from "../lib/schema";
import { feature } from "../lib/features";
import { Loading } from "./LogoLoader";

export default function RecipePage({ id }: { id: string }) {
  const [recipe, setRecipe] = useState<SavedRecipe | null | undefined>(undefined);
  // Just added: ask about family cookbooks over the recipe (lib/cookbookHint.ts).
  const [offerBooks, setOfferBooks] = useState(false);
  useEffect(() => {
    if (takeCookbookOffer(id)) setOfferBooks(true);
  }, [id]);
  /**
   * Same labels on this recipe's cookbook copies (picking up any they had that
   * this was missing) and on your published copy in The Mix.
   */
  async function syncLabels(updated: SavedRecipe, before: string[]) {
    if (!cloudState().uid) return;
    let tags = updated.tags ?? [];
    // Offline or not signed in: they catch up the next time labels change.
    if (feature("family")) {
      try {
        const merged = await syncLabelsToCookbooks(updated, before);
        if (!sameLabels(merged, tags)) {
          const latest = (await getRecipe(updated.id)) ?? updated;
          await saveRecipe({ ...latest, tags: merged });
          setRecipe((r) => (r && r.id === updated.id ? { ...r, tags: merged } : r));
          tags = merged;
        }
      } catch {
        /* see above */
      }
    }
    await syncLabelsToMix(updated.id, tags).catch(() => {});
  }
  const [showPhotos, setShowPhotos] = useState(false);
  const [editing, setEditing] = useState(() => {
    try {
      if (sessionStorage.getItem("recipe-builder.editAfterCopy") !== id) return false;
      sessionStorage.removeItem("recipe-builder.editAfterCopy");
      return true;
    } catch {
      return false;
    }
  });
  // "Start cooking" from the Tonight screen opens straight into cooking mode.
  const [cooking, setCooking] = useState(() => {
    try {
      if (sessionStorage.getItem("recipe-builder.cookOnOpen") !== id) return false;
      sessionStorage.removeItem("recipe-builder.cookOnOpen");
      cookStart(id);
      return true;
    } catch {
      return false;
    }
  });
  // Bumped when cooking mode closes, so the recipe view re-reads progress made there.
  const [viewKey, setViewKey] = useState(0);
  const timers = useTimers();
  // Shopping list count for the bag button; refreshes when the list changes.
  const [onList, setOnList] = useState(() => loadShopping().recipes.length);
  useEffect(() => {
    const update = () => setOnList(loadShopping().recipes.length);
    window.addEventListener("shopping-changed", update);
    return () => window.removeEventListener("shopping-changed", update);
  }, []);
  // "I made this": the pantry snapshot before subtracting, kept 12 h so it can be undone.
  const madeKey = `recipe-builder.made.${id}`;
  const [made, setMade] = useState<{ at: number; undo: Record<string, PantryItem | null>; used?: UsedAmounts; rescuedAt?: number | null } | null>(() => {
    try {
      const m = JSON.parse(localStorage.getItem(madeKey) ?? "null") as { at: number; undo: Record<string, PantryItem | null>; used?: UsedAmounts; rescuedAt?: number | null } | null;
      return m && Date.now() - m.at < 12 * 3600_000 ? m : null;
    } catch {
      return null;
    }
  });
  const rememberMade = (m: typeof made) => {
    setMade(m);
    try {
      if (m) localStorage.setItem(madeKey, JSON.stringify(m));
      else localStorage.removeItem(madeKey);
    } catch {
      /* ignore */
    }
  };
  function madeIt() {
    if (!recipe || made) return;
    const { changes, undo, used, rescuedAt } = useForRecipe(applySwaps(recipe), loadProgress(recipe.id).scale);
    rememberMade({ at: Date.now(), undo, used, rescuedAt });
    // So "Undo made" later (Week or History) can put exactly this back. Not marked today yet: any old record is stale.
    recordUse(recipe.id, dayKey(new Date()), used, { fresh: !madeToday(recipe), rescuedAt });
    const updated = markMade(recipe);
    if (updated !== recipe) {
      setRecipe(updated);
      void saveRecipe(updated);
    }
    const froze = freezeHalf();
    showToast(
      (changes.length ? `Pantry: ${changes.map((c) => `${c.name} ${c.left}`).join("; ")}` : "Nothing in your pantry matched this recipe.") +
        (froze ? " · Half is on your freezer list." : ""),
    );
  }

  /** "Double it and freeze half": once made, half goes on the freezer list and the size goes back. */
  function freezeHalf(): boolean {
    if (!recipe) return false;
    const done = freezeHalfIfPlanned(recipe.id, recipe.title, loadProgress(recipe.id), (p) =>
      saveProgress(recipe.id, { ...loadProgress(recipe.id), ...p }),
    );
    if (done) setViewKey((k) => k + 1); // show the usual size again
    return done;
  }
  const [toast, showToast] = useToast();
  /** A new try from Perfect it, or going back to an earlier one. */
  async function saveTry(updated: SavedRecipe) {
    await saveRecipe(updated);
    // Step and ingredient positions may have changed: keep only the chosen size.
    saveProgress(updated.id, { have: [], done: [], added: [], scale: loadProgress(updated.id).scale });
    setRecipe(updated);
    setViewKey((k) => k + 1);
    window.scrollTo(0, 0);
    showToast(`Now on try ${allTries(updated).length}`);
  }
  // The original and its versions ("my version"), for the line under the title.
  const [versions, setVersions] = useState<SavedRecipe[]>([]);
  // Another saved recipe that looks like this one.
  const [twins, setTwins] = useState<{ recipe: SavedRecipe; reason: string }[]>([]);
  const [dupTick, setDupTick] = useState(0);
  useEffect(() => {
    if (!recipe) return;
    listRecipes().then((all) => {
      setVersions(family(recipe, all));
      setTwins(duplicatesOf(recipe, all, notDuplicates()));
    }, () => {});
  }, [recipe, dupTick]);

  async function copyRecipe() {
    if (!recipe) return;
    const copy = makeVariant(recipe, newId());
    await saveRecipe(copy);
    // Open the copy straight in the editor, so it can be made your own.
    try {
      sessionStorage.setItem("recipe-builder.editAfterCopy", copy.id);
    } catch {
      /* it just opens normally */
    }
    navigate({ name: "recipe", id: copy.id });
  }
  // Built ahead of time: iPhones only allow the share sheet to open straight
  // after a tap, so nothing slow may happen between the tap and share().
  const [link, setLink] = useState("");

  useEffect(() => {
    setLink("");
    // Share the version you cook: chosen substitutes included.
    if (recipe) recipeLink(applySwaps(recipe)).then(setLink, () => setLink(""));
  }, [recipe]);

  useEffect(() => {
    const load = () => getRecipe(id).then((r) => setRecipe(r ?? null), () => setRecipe(null));
    void load();
    window.addEventListener("recipes-synced", load);
    return () => window.removeEventListener("recipes-synced", load);
  }, [id]);

  // Keep the screen on while a recipe is open — no greasy-finger unlocking mid-recipe.
  // Let go of it while the camera is open (iPhones can show a black camera
  // screen while a page holds the screen awake), and take it back afterwards.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let paused = false;
    const acquire = () => {
      if (!paused && !lock && document.visibilityState === "visible" && "wakeLock" in navigator) {
        navigator.wakeLock.request("screen").then(
          (l) => {
            lock = l;
            l.addEventListener("release", () => (lock = null));
          },
          () => {},
        );
      }
    };
    const pause = () => {
      paused = true;
      lock?.release().catch(() => {});
      lock = null;
    };
    const resume = () => {
      paused = false;
      acquire();
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    window.addEventListener("camera-opening", pause);
    window.addEventListener("camera-closed", resume);
    return () => {
      document.removeEventListener("visibilitychange", acquire);
      window.removeEventListener("camera-opening", pause);
      window.removeEventListener("camera-closed", resume);
      lock?.release().catch(() => {});
    };
  }, []);

  // Deleted right away; "Undo" shows for a few seconds on the recipe list.
  async function remove() {
    if (!recipe) return;
    await deleteWithUndo(recipe);
    navigate({ name: "library" }, true);
  }

  async function toggleFavorite() {
    if (!recipe) return;
    const updated = { ...recipe, favorite: !recipe.favorite };
    setRecipe(updated);
    await saveRecipe(updated);
    showToast(updated.favorite ? "Added to Favorites" : "Removed from Favorites");
  }

  async function share() {
    if (!recipe) return;
    // A short message with a link that opens this recipe in the app. If the
    // link couldn't be made, send the full recipe as text instead.
    const result = link
      ? await shareText(
          recipe.title,
          `${recipe.title}${activeSwaps(recipe).size ? " (my version, with substitutions)" : ""}\nOpen the recipe in Cardamix:`,
          link,
        )
      : await shareText(recipe.title, recipeToText(applySwaps(recipe), loadProgress(recipe.id).scale));
    if (result === "copied") showToast("Link copied — paste it in a message");
    if (result === "failed") showToast("Sharing isn't available in this browser");
  }

  return (
    <>
      <Header
        title={editing ? "Edit recipe" : ""}
        back={editing ? undefined : href({ name: "library" })}
        actions={
          recipe && !editing ? (
            <>
              <button
                className={recipe.favorite ? "icon-btn starred" : "icon-btn"}
                onClick={toggleFavorite}
                aria-label={recipe.favorite ? "Remove from favorites" : "Add to favorites"}
                aria-pressed={!!recipe.favorite}
              >
                <Icon name="star" filled={!!recipe.favorite} />
              </button>
              <a
                className="icon-btn badge-host"
                href={href({ name: "shopping" })}
                aria-label={`Shopping list${onList ? `, ${onList} recipes` : ""}`}
              >
                <Icon name="bag" />
                {onList > 0 && <span className="badge">{onList}</span>}
              </a>
              <button className="icon-btn" onClick={share} aria-label="Share recipe">
                <Icon name="share" />
              </button>
              <button className="icon-btn" onClick={() => setEditing(true)} aria-label="Edit recipe">
                <Icon name="edit" />
              </button>
            </>
          ) : null
        }
      />
      <main className="page">
        {recipe === undefined && <Loading />}
        {recipe === null && <div className="callout error">That recipe wasn't found on this device.</div>}
        {recipe && editing && (
          <RecipeEditor
            recipe={recipe}
            askWhy={feature("tries")}
            onCancel={() => setEditing(false)}
            onDelete={() => void remove()}
            onSave={async (edited, why) => {
              // The version before the edit stays in the recipe's history (lib/tries.ts). Always kept:
              // switching "Recipe history" off only hides it, like every feature switch.
              const updated = recordTry(recipe, edited, "edit", why);
              await saveRecipe(updated);
              void syncLabels(updated, recipe.tags ?? []);
              // Step and ingredient positions may have changed: keep only the chosen size.
              saveProgress(updated.id, { have: [], done: [], added: [], scale: loadProgress(updated.id).scale });
              setRecipe(updated);
              setEditing(false);
              window.scrollTo(0, 0);
            }}
          />
        )}
        {recipe && !editing && twins.length > 0 && (
          <div className="callout small duplicate-note">
            <strong>Possible duplicate</strong> of{" "}
            {twins.map((t, i) => (
              <span key={t.recipe.id}>
                {i > 0 && ", "}
                <a href={href({ name: "recipe", id: t.recipe.id })}>“{t.recipe.title}”</a>
              </span>
            ))}{" "}
            <span className="muted">({twins[0].reason})</span>.{" "}
            <button
              className="link-btn small"
              onClick={() => {
                twins.forEach((t) => markNotDuplicates(recipe.id, t.recipe.id));
                setDupTick((n) => n + 1);
              }}
            >
              Not a duplicate
            </button>
          </div>
        )}
        {/* Not over the editor or cooking mode: it waits until you're back on the recipe. */}
        {recipe && offerBooks && !editing && !cooking && <AddToBooksPrompt recipe={recipe} onDone={() => setOfferBooks(false)} />}
        {recipe && !editing && (
          <>
            <TimerBar {...timers} />
            <RecipeView
              key={`${recipe.id}-${viewKey}`}
              onStartCooking={
                feature("cookMode")
                  ? () => {
                      cookStart(recipe.id); // starts the clock for "how long did it take?"
                      setCooking(true);
                    }
                  : undefined
              }
              onMade={feature("pantry") ? madeIt : undefined}
              made={made && { at: made.at, onUndo: () => {
                  restore(made.undo);
                  // Put back just now: off the record (an earlier marking's amounts stay).
                  if (made.used) forgetUse(recipe.id, dayKey(new Date(made.at)), made.used, made.rescuedAt ?? null);
                  rememberMade(null);
                  const updated = unmarkMadeToday(recipe, made.at); // the day it was made, even after midnight
                  setRecipe(updated);
                  void saveRecipe(updated);
                  showToast("Pantry change undone");
                } }}
              top={
                <>
                  {feature("mealTime") && <PlanMeal recipe={{ ...applySwaps(recipe), cookLog: recipe.cookLog }} recipeId={recipe.id} />}
                  {feature("weekPlanner") && <AddToWeek recipeId={recipe.id} />}
                  {feature("thaw") && <ThawNote key={`thaw-${viewKey}`} recipe={applySwaps(recipe)} saved={recipe} scale={loadProgress(recipe.id).scale} />}
                  {feature("freezeHalf") && <FreezeHalf key={viewKey} recipeId={recipe.id} onChange={() => setViewKey((k) => k + 1)} />}
                </>
              }
              recipe={applySwaps(recipe)}
              recipeId={recipe.id}
              photo={feature("notes") ? recipe.dishPhoto : undefined}
              versions={feature("versions") && versions.length > 1 ? versions.map((v) => ({ id: v.id, title: v.title, original: !v.variantOf })) : undefined}
              warningsHidden={!!recipe.warningsChecked && recipe.warningsChecked === warningsKey(recipe.warnings)}
              onRetake={recipe.photos.length > 0 && !recipe.source ? () => navigate({ name: "scan", retake: recipe.id }) : undefined}
              onWarningsChecked={async () => {
                const updated = { ...recipe, warningsChecked: warningsKey(recipe.warnings), updatedAt: Date.now() };
                setRecipe(updated);
                await saveRecipe(updated);
                showToast("Hidden for good — new notes will still show");
              }}
              onTagsChange={async (tags) => {
                const updated = { ...recipe, tags: cleanTags(tags) };
                setRecipe(updated);
                await saveRecipe(updated);
                void syncLabels(updated, recipe.tags ?? []);
              }}
              swaps={activeSwaps(recipe)}
              onUndoSwap={async (i) => {
                const byIndex = { ...recipe.swaps!.byIndex };
                delete byIndex[i];
                const updated = { ...recipe, swaps: { ...recipe.swaps!, byIndex } };
                setRecipe(updated);
                await saveRecipe(updated);
              }}
              myNotes={
                <>
                  {feature("notes") && <MyNotes
                    key={recipe.id}
                    recipe={recipe}
                    onMarkedMade={() => freezeHalf() && showToast("Half is on your freezer list.")}
                    onDelete={() => void remove()}
                    onSaved={async (updated) => {
                      setRecipe(updated);
                      await saveRecipe(updated);
                    }}
                  />}
                </>
              }
              extra={
                <>
                  {feature("perfect") && (
                    <Fold title="Perfect it" summary="Tell Cardamix what's off" className="fold-single perfect-fold">
                      <PerfectIt recipe={recipe} onSaved={saveTry} />
                    </Fold>
                  )}
                  {feature("tries") && allTries(recipe).length > 1 && (
                    <Fold title="Your tries" summary={`${allTries(recipe).length} versions`} className="fold-single tries-fold">
                      <TriesSection recipe={recipe} onSaved={saveTry} />
                    </Fold>
                  )}
                  {feature("avoid") && <Substitutes
                    recipe={recipe}
                    onSaved={async (updated) => {
                      await saveRecipe(updated);
                      setRecipe(updated);
                    }}
                  />}
                  {feature("nutrition") && (
                    <Fold title="Nutrition" summary={recipe.nutrition ? `${Math.round(recipe.nutrition.result.per_serving.calories)} cal / serving` : undefined} className="fold-single">
                      <NutritionSection
                        recipe={recipe}
                        onSaved={async (updated) => {
                          await saveRecipe(updated);
                          setRecipe(updated);
                        }}
                      />
                    </Fold>
                  )}
                </>
              }
            />
            {(feature("family") || feature("mix") || feature("print") || feature("versions")) && (
              <Fold title="Share, print & copy" className="no-print share-fold">
                {feature("family") && <ShareToFamily recipe={recipe} />}
                {feature("mix") && <PublishToMix recipe={recipe} />}
                <div className="button-row print-link no-print">
                  {feature("print") && (
                    <a className="btn" href={href({ name: "print", id: recipe.id })}>
                      <Icon name="download" size={18} /> Print or save as PDF
                    </a>
                  )}
                  {feature("versions") && (
                    <button className="btn" onClick={copyRecipe}>
                      <Icon name="plus" size={18} /> Make my own version
                    </button>
                  )}
                </div>
              </Fold>
            )}
            {recipe.source && (
              <p className="muted small source-line">
                {recipe.source && (
                  <>
                    From{" "}
                    <a href={recipe.source} target="_blank" rel="noopener noreferrer">
                      {new URL(recipe.source).hostname.replace(/^www\./, "")}
                    </a>
                  </>
                )}
              </p>
            )}
            {recipe.photos.length > 0 && (
              <section className="original no-print">
                <button className="btn" onClick={() => setShowPhotos((s) => !s)}>
                  {showPhotos ? "Hide original card" : "Show original card"}
                </button>
                {showPhotos && recipe.photos.map((p, i) => <img key={i} src={p} alt={`Original card photo ${i + 1}`} />)}
              </section>
            )}
          </>
        )}
      </main>
      {recipe && cooking && (
        <CookMode
          recipe={applySwaps(recipe)}
          recipeId={recipe.id}
          timers={timers}
          plannedMinutes={getPlan(recipe.id)?.minutes}
          onMade={feature("pantry") ? madeIt : undefined}
          onPhoto={
            feature("notes") && !recipe.dishPhoto
              ? async (dishPhoto) => {
                  const latest = (await getRecipe(recipe.id)) ?? recipe;
                  const updated = { ...latest, dishPhoto };
                  setRecipe(updated);
                  await saveRecipe(updated);
                }
              : undefined
          }
          onLog={async (minutes) => {
            const scale = loadProgress(recipe.id).scale;
            const updated = { ...recipe, cookLog: [...(recipe.cookLog ?? []), { at: Date.now(), minutes, scale }] };
            setRecipe(updated);
            await saveRecipe(updated);
            clearPlan(recipe.id);
            clearCookStart(recipe.id);
          }}
          onClose={() => {
            setCooking(false);
            setViewKey((k) => k + 1);
          }}
        />
      )}
      {toast}
    </>
  );
}
