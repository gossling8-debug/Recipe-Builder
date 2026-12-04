import { beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for the browser's saved settings (these tests run without a browser).
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
});
import { madeThatDay, markMadeOn } from "./made";
import { markMadeOnDay, pantryPreview, undoMadeOnDay } from "./madeOn";
import { loadPantry, putBack, savePantry, useForRecipe } from "./pantry";
import { forgetUse, forgetUsesFor, hasUse, recordUse, takeUse } from "./pantryUse";
import { loadRescued, noteRescued } from "./rescued";
import type { SavedRecipe } from "./schema";
import { formatQty, parseQty } from "./qty";
import { dayKey, loadWeek, movePastMeal, noonOf, pastPlans, recentPast, removePastMeal } from "./week";

const NOW = new Date(2026, 11, 4, 9, 0); // Friday Dec 4, 9am
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m, d, h).getTime();

const recipe = (over: Partial<SavedRecipe> = {}): SavedRecipe => ({
  id: "r1",
  createdAt: 0,
  photos: [],
  title: "Pancakes",
  servings: null,
  time: null,
  ingredients: [
    { quantity: "1", unit: "cup", name: "flour", preparation: null, section: null },
    { quantity: "2", unit: "", name: "eggs", preparation: null, section: null },
  ],
  steps: [],
  notes: null,
  tags: [],
  warnings: [],
  ...over,
});
const pantryWith = (items: Record<string, string>) =>
  savePantry(Object.fromEntries(Object.entries(items).map(([k, q]) => [k, { key: k, name: k, qty: parseQty(q, k), updatedAt: 0 }])));
const amount = (k: string) => {
  const it = loadPantry()[k];
  return it ? (it.qty ? formatQty(it.qty) : "?") : "none";
};

beforeEach(() => store.clear());

describe("marking a meal made on an earlier day", () => {
  it("adds that day once, and never a day still to come", () => {
    const r = markMadeOn(recipe(), at(2026, 11, 2), NOW.getTime());
    expect(madeThatDay(r, at(2026, 11, 2, 20))).toBe(true);
    expect(markMadeOn(r, at(2026, 11, 2, 8), NOW.getTime())).toBe(r); // same day again
    expect(markMadeOn(recipe(), at(2026, 11, 5), NOW.getTime()).madeOn).toBeUndefined(); // tomorrow
  });
  it("today works even before noon (stamped now, not later today)", () => {
    const r = markMadeOn(recipe(), noonOf(dayKey(NOW)), NOW.getTime());
    expect(r.madeOn).toEqual([NOW.getTime()]);
  });
});

describe("the last 7 days of the plan", () => {
  beforeEach(() =>
    localStorage.setItem(
      "recipe-builder.week",
      JSON.stringify({
        days: {
          "2026-11-20": [{ id: "old", scale: 1 }], // 14 days ago: kept, but not shown
          "2026-12-01": [{ id: "a", scale: 1 }, { id: "b", scale: 2, auto: true }],
          "2026-12-03": [{ id: "c", scale: 1 }],
          "2026-12-04": [{ id: "today", scale: 1 }],
        },
      }),
    ),
  );
  it("lists days before today, newest first, leaving out empty days and older ones", () => {
    expect(recentPast(7, NOW).map((d) => [d.key, d.meals.map((m) => m.id)])).toEqual([
      ["2026-12-03", ["c"]],
      ["2026-12-01", ["a", "b"]],
    ]);
  });
  it("takes a meal off a past day, and only a past day", () => {
    removePastMeal("2026-12-01", 0, NOW);
    expect(pastPlans(NOW)["2026-12-01"].map((m) => m.id)).toEqual(["b"]);
    removePastMeal("2026-12-04", 0, NOW);
    expect(loadWeek(NOW).days["2026-12-04"].map((m) => m.id)).toEqual(["today"]);
  });
  it("moves a meal that wasn't made to today or later (no longer marked as auto-picked)", () => {
    movePastMeal("2026-12-01", 1, "2026-12-04", NOW);
    expect(pastPlans(NOW)["2026-12-01"].map((m) => m.id)).toEqual(["a"]);
    expect(loadWeek(NOW).days["2026-12-04"]).toEqual([{ id: "today", scale: 1 }, { id: "b", scale: 2 }]);
    movePastMeal("2026-12-03", 0, "2026-12-02", NOW); // into the past: refused
    expect(pastPlans(NOW)["2026-12-03"].map((m) => m.id)).toEqual(["c"]);
  });
});

describe("pantry: preview, what was used, putting it back", () => {
  it("a preview shows the change without making it", () => {
    pantryWith({ flour: "2 cups" });
    expect(pantryPreview(recipe(), 1)).toEqual([{ name: "flour", left: "≈ 1 cup left" }]);
    expect(amount("flour")).toBe("2 cups");
  });
  it("remembers how much was used, and putting it back adds to what's there now", () => {
    pantryWith({ flour: "2 cups", egg: "2" });
    const { used } = useForRecipe(recipe(), 1);
    expect(amount("flour")).toBe("1 cup");
    expect(loadPantry().egg).toBeUndefined(); // used up
    pantryWith({ flour: "3 cups" }); // bought more since
    expect(putBack(used).sort()).toEqual(["egg", "flour"]);
    expect(amount("flour")).toBe("4 cups");
    expect(amount("egg")).toBe("2 eggs"); // used up, so it comes back
  });
  it("an item the meal used up comes back with its dates and how it's stored", () => {
    const useBy = NOW.getTime() + 30 * 86_400_000;
    savePantry({ egg: { key: "egg", name: "eggs", qty: parseQty("2", "eggs"), updatedAt: 0, useBy, storage: "frozen", boughtAt: 5 } });
    const { used } = useForRecipe(recipe(), 1);
    expect(loadPantry().egg).toBeUndefined();
    putBack(used);
    expect(loadPantry().egg).toMatchObject({ name: "eggs", useBy, storage: "frozen", boughtAt: 5 });
    expect(amount("egg")).toBe("2 eggs");
  });
  it("putting back takes back only that meal's \"food saved\" credit, not another meal's", () => {
    const qty = parseQty("1 cup", "spinach")!;
    noteRescued([{ key: "spinach", name: "spinach", qty }], 100); // the meal being undone
    noteRescued([{ key: "spinach", name: "spinach", qty }], 200); // another meal
    putBack({ spinach: { name: "spinach", qty } }, [100]);
    expect(loadRescued().map((r) => r.at)).toEqual([200]);
  });
  it("records of what a meal used: merged if marked twice, taken once, gone after 30 days", () => {
    const used = { flour: { name: "flour", qty: parseQty("1 cup", "flour")! } };
    recordUse("r1", "2026-12-01", used, { fresh: true }, 0);
    recordUse("r1", "2026-12-01", used, { fresh: false }, 1);
    expect(formatQty(takeUse("r1", "2026-12-01", 2)!.used.flour.qty)).toBe("2 cups");
    expect(takeUse("r1", "2026-12-01", 3)).toBeNull();
    recordUse("r1", "2026-12-02", used, { fresh: true }, 0);
    recordUse("r2", "2026-12-02", used, { fresh: true }, 31 * 86_400_000); // saving prunes old records
    expect(hasUse("r1", "2026-12-02")).toBe(false);
    expect(hasUse("r2", "2026-12-02")).toBe(true);
  });
  it("a day marked fresh replaces an old record whose mark was removed some other way", () => {
    const used = { flour: { name: "flour", qty: parseQty("1 cup", "flour")! } };
    recordUse("r1", "2026-12-01", used, { fresh: true }, 0);
    recordUse("r1", "2026-12-01", used, { fresh: true }, 1);
    expect(formatQty(takeUse("r1", "2026-12-01", 2)!.used.flour.qty)).toBe("1 cup");
  });
  it("the quick undo takes only its own amounts off the record, keeping an earlier marking's", () => {
    const cup = { flour: { name: "flour", qty: parseQty("1 cup", "flour")! } };
    recordUse("r1", "2026-12-04", cup, { fresh: true, rescuedAt: 10 }, 0); // marked from "Made it on another day…"
    recordUse("r1", "2026-12-04", cup, { fresh: false, rescuedAt: 20 }, 1); // then "I made this"
    forgetUse("r1", "2026-12-04", cup, 20, 2); // its 12-hour undo
    const rec = takeUse("r1", "2026-12-04", 3)!;
    expect(formatQty(rec.used.flour.qty)).toBe("1 cup");
    expect(rec.rescuedAt).toEqual([10]);
  });
  it("clearing a recipe's history forgets what its meals used", () => {
    const used = { flour: { name: "flour", qty: parseQty("1 cup", "flour")! } };
    recordUse("r1", "2026-12-01", used, { fresh: true }, 0);
    recordUse("r10", "2026-12-01", used, { fresh: true }, 0);
    forgetUsesFor("r1", 1);
    expect(hasUse("r1", "2026-12-01")).toBe(false);
    expect(hasUse("r10", "2026-12-01")).toBe(true);
  });
});

const saved: SavedRecipe[] = [];
const save = async (r: SavedRecipe) => void saved.push(r);
const failing = async () => {
  throw new Error("offline");
};

describe("made on another day, then undone", () => {
  beforeEach(() => (saved.length = 0));
  it("takes from the pantry only when asked, and undo puts exactly that back", async () => {
    pantryWith({ flour: "2 cups" });
    const day = at(2026, 11, 2);
    const kept = await markMadeOnDay(recipe(), day, { takeFromPantry: false, scale: 1 }, save, NOW.getTime());
    expect(amount("flour")).toBe("2 cups");
    expect(madeThatDay(kept.recipe, day)).toBe(true);
    expect(saved).toEqual([kept.recipe]);

    const { recipe: made, changes } = await markMadeOnDay(recipe(), day, { takeFromPantry: true, scale: 2 }, save, NOW.getTime());
    expect(changes).toEqual([{ name: "flour", left: "used up" }]);
    expect(amount("flour")).toBe("none");

    const { recipe: undone, putBack: back } = await undoMadeOnDay(made, day, save, NOW.getTime());
    expect(madeThatDay(undone, day)).toBe(false);
    expect(saved.at(-1)).toBe(undone);
    expect(back).toEqual(["flour"]);
    expect(amount("flour")).toBe("2 cups");
    // Undoing again puts nothing back twice.
    expect((await undoMadeOnDay(undone, day, save, NOW.getTime())).putBack).toEqual([]);
    expect(amount("flour")).toBe("2 cups");
  });
  it("a day already marked takes nothing from the pantry again", async () => {
    pantryWith({ flour: "2 cups" });
    const day = at(2026, 11, 2);
    const once = markMadeOn(recipe(), day, NOW.getTime());
    expect((await markMadeOnDay(once, day, { takeFromPantry: true, scale: 1 }, save, NOW.getTime())).changes).toEqual([]);
    expect(amount("flour")).toBe("2 cups");
  });
  it("if saving fails, the pantry isn't touched, so trying again takes it only once", async () => {
    pantryWith({ flour: "2 cups" });
    const day = at(2026, 11, 2);
    await expect(markMadeOnDay(recipe(), day, { takeFromPantry: true, scale: 1 }, failing, NOW.getTime())).rejects.toThrow("offline");
    expect(amount("flour")).toBe("2 cups");
    const { recipe: made } = await markMadeOnDay(recipe(), day, { takeFromPantry: true, scale: 1 }, save, NOW.getTime());
    expect(amount("flour")).toBe("1 cup");
    // Same for undo: a failed save puts nothing back and keeps the record for the retry.
    await expect(undoMadeOnDay(made, day, failing, NOW.getTime())).rejects.toThrow("offline");
    expect(amount("flour")).toBe("1 cup");
    await undoMadeOnDay(made, day, save, NOW.getTime());
    expect(amount("flour")).toBe("2 cups");
  });
  it("a meal marked days later gets no \"food saved\" credit (whether it was about to go bad then isn't known)", async () => {
    savePantry({ flour: { key: "flour", name: "flour", qty: parseQty("2 cups", "flour"), updatedAt: 0, useBy: Date.now() + 3_600_000 } });
    await markMadeOnDay(recipe(), at(2026, 11, 2), { takeFromPantry: true, scale: 1 }, save, NOW.getTime());
    expect(amount("flour")).toBe("1 cup");
    expect(loadRescued()).toEqual([]);
  });
});
