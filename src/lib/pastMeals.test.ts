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
import { hasUse, recordUse, takeUse } from "./pantryUse";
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
  it("records of what a meal used: merged if marked twice, taken once, gone after 30 days", () => {
    const used = { flour: { name: "flour", qty: parseQty("1 cup", "flour")! } };
    recordUse("r1", "2026-12-01", used, 0);
    recordUse("r1", "2026-12-01", used, 1);
    expect(formatQty(takeUse("r1", "2026-12-01", 2)!.used.flour.qty)).toBe("2 cups");
    expect(takeUse("r1", "2026-12-01", 3)).toBeNull();
    recordUse("r1", "2026-12-02", used, 0);
    recordUse("r2", "2026-12-02", used, 31 * 86_400_000); // saving prunes old records
    expect(hasUse("r1", "2026-12-02")).toBe(false);
    expect(hasUse("r2", "2026-12-02")).toBe(true);
  });
});

describe("made on another day, then undone", () => {
  it("takes from the pantry only when asked, and undo puts exactly that back", () => {
    pantryWith({ flour: "2 cups" });
    const day = at(2026, 11, 2);
    const kept = markMadeOnDay(recipe(), day, { takeFromPantry: false, scale: 1 }, NOW.getTime());
    expect(amount("flour")).toBe("2 cups");
    expect(madeThatDay(kept.recipe, day)).toBe(true);

    const { recipe: made, changes } = markMadeOnDay(recipe(), day, { takeFromPantry: true, scale: 2 }, NOW.getTime());
    expect(changes).toEqual([{ name: "flour", left: "used up" }]);
    expect(amount("flour")).toBe("none");

    const { recipe: undone, putBack: back } = undoMadeOnDay(made, day, NOW.getTime());
    expect(madeThatDay(undone, day)).toBe(false);
    expect(back).toEqual(["flour"]);
    expect(amount("flour")).toBe("2 cups");
    // Undoing again puts nothing back twice.
    expect(undoMadeOnDay(undone, day, NOW.getTime()).putBack).toEqual([]);
    expect(amount("flour")).toBe("2 cups");
  });
  it("a day already marked takes nothing from the pantry again", () => {
    pantryWith({ flour: "2 cups" });
    const day = at(2026, 11, 2);
    const once = markMadeOn(recipe(), day, NOW.getTime());
    expect(markMadeOnDay(once, day, { takeFromPantry: true, scale: 1 }, NOW.getTime()).changes).toEqual([]);
    expect(amount("flour")).toBe("2 cups");
  });
});
