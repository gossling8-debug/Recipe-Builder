import { describe, expect, it } from "vitest";
import { allTries, changeSummary, diffLines, EDIT_GROUP_MS, MAX_TRIES, recordTry, restoreTry, triesForAi } from "./tries";
import { retakeInto } from "./retake";
import type { SavedRecipe } from "./schema";

const seg = (text: string, ingredient_index: number | null = null, amount: string | null = null) => ({ text, ingredient_index, amount });
const ing = (quantity: string, unit: string, name: string) => ({ quantity, unit, name, preparation: null, section: null });
const T0 = 1_700_000_000_000;
const start: SavedRecipe = {
  id: "r1",
  createdAt: T0,
  photos: ["data:image/jpeg;base64,AAAA"],
  title: "Roast Chicken",
  servings: "Serves 4",
  time: "1 hr",
  ingredients: [ing("1", "", "whole chicken"), ing("1", "Tbsp", "salt")],
  steps: [{ segments: [seg("Salt the "), seg("chicken", 0, "1")] }, { segments: [seg("Roast 1 hour.")] }],
  notes: null,
  tags: ["Dinner"],
  warnings: [],
  rating: 3,
  makeAgain: false,
};
const lessSalt = (r: SavedRecipe): SavedRecipe => ({ ...r, ingredients: [r.ingredients[0], ing("2", "tsp", "salt")] });

describe("a recipe's tries", () => {
  it("keeps the version before a change, without its photos, and remembers how it was rated", () => {
    const next = recordTry(start, lessSalt(start), "perfect", "too salty → Use less salt", T0 + 1000);
    expect(next.tries).toHaveLength(1);
    expect(next.tries![0]).toMatchObject({ how: "start", at: T0, rating: 3, makeAgain: false });
    expect(next.tries![0].recipe.ingredients[1].quantity).toBe("1");
    expect(JSON.stringify(next.tries)).not.toContain("base64");
    expect(next.tryNote).toEqual({ at: T0 + 1000, how: "perfect", note: "too salty → Use less salt" });
    // The new version hasn't been cooked yet: no stars (the old ones stay on try 1).
    expect(next.rating).toBeUndefined();
    expect(allTries(next).map((t) => [t.n, t.current])).toEqual([[1, false], [2, true]]);
  });

  it("adds nothing when the recipe didn't change", () => {
    expect(recordTry(start, { ...start, favorite: true }, "edit", "", T0 + 1).tries).toBeUndefined();
  });

  it("counts hand edits close together as one try, unless the cook says what changed", () => {
    const a = recordTry(start, lessSalt(start), "edit", "", T0 + 1000);
    const b = recordTry(a, { ...a, title: "Roast Chicken!" }, "edit", "", T0 + 2000);
    expect(b.tries).toHaveLength(1);
    expect(b.tries![0].recipe.title).toBe("Roast Chicken"); // the version before the editing started
    expect(b.rating).toBe(3); // hand edits keep the stars
    const c = recordTry(b, { ...b, time: "70 min" }, "edit", "roast longer", T0 + 3000);
    expect(c.tries).toHaveLength(2);
    const d = recordTry(c, { ...c, time: "75 min" }, "edit", "", T0 + 4000 + EDIT_GROUP_MS);
    expect(d.tries).toHaveLength(3);
  });

  it("goes back to an earlier try, keeps the one it leaves, and brings back that try's stars", () => {
    const two = recordTry(start, lessSalt(start), "perfect", "too salty", T0 + 1000);
    const rated = { ...two, rating: 5 };
    const back = restoreTry(rated, 0, T0 + 2000);
    expect(back.ingredients[1].quantity).toBe("1");
    expect(back.rating).toBe(3);
    expect(back.makeAgain).toBe(false);
    expect(back.tries).toHaveLength(2);
    expect(back.tries![1]).toMatchObject({ how: "perfect", rating: 5 });
    expect(back.tryNote).toMatchObject({ how: "restore", note: "Went back to where it started" });
    expect(back.photos).toEqual(start.photos);
    expect(restoreTry(back, 9)).toBe(back);
    // Going back to a try that's the same as now changes nothing (and saves nothing).
    expect(restoreTry(back, 0)).toBe(back);
  });

  it("brings back the double-check notes that went with a try, but hiding them isn't a new try", () => {
    const warned = { ...start, warnings: ["Check the salt"] };
    expect(recordTry(warned, { ...warned, warnings: [] }, "edit", "", T0 + 1).tries).toBeUndefined();
    const two = recordTry(warned, { ...lessSalt(warned), warnings: ["Brine in the fridge"] }, "perfect", "x", T0 + 1000);
    expect(restoreTry(two, 0, T0 + 2000).warnings).toEqual(["Check the salt"]);
  });

  it("keeps the old reading when the photo is retaken", () => {
    const two = recordTry(start, lessSalt(start), "perfect", "too salty", T0 + 1000);
    const retaken = retakeInto(two, { ...start, title: "Roast Chicken (reread)", ingredients: [ing("1", "", "chicken")] }, ["data:new"], 0, T0 + 2000);
    expect(retaken.tries).toHaveLength(2);
    expect(retaken.tries![1].recipe.ingredients[1].quantity).toBe("2"); // the Perfect it version
    expect(retaken.tryNote).toMatchObject({ note: "Retook the photo" });
  });

  it("keeps where it started and the most recent tries when there are too many", () => {
    let r = start;
    for (let i = 1; i <= MAX_TRIES + 10; i++) r = recordTry(r, { ...r, time: `${i} min` }, "perfect", `try ${i}`, T0 + i);
    expect(r.tries).toHaveLength(MAX_TRIES);
    expect(r.tries![0].how).toBe("start");
    expect(r.tries!.at(-1)!.note).toBe(`try ${MAX_TRIES + 9}`);
  });

  it("says what changed between two tries", () => {
    expect(diffLines(["a", "b", "c"], ["a", "c", "d"])).toEqual([
      { kind: "same", text: "a" },
      { kind: "removed", text: "b" },
      { kind: "same", text: "c" },
      { kind: "added", text: "d" },
    ]);
    expect(changeSummary(start, lessSalt(start))).toBe("Changed: 1 ingredient");
    expect(changeSummary(start, { ...start, steps: [start.steps[0]], time: "2 hr" })).toBe("Changed: 1 step, servings or time");
  });

  it("tells Perfect it what was tried and how it went", () => {
    expect(triesForAi(start)).toEqual([]);
    const two = { ...recordTry(start, lessSalt(start), "perfect", "too salty → Use less salt", T0 + 1000), rating: 4, makeAgain: true };
    expect(triesForAi(two)).toEqual([
      "Try 1: where it started — rated 3★, wouldn't make again",
      "Try 2 (current): too salty → Use less salt — rated 4★, would make again",
    ]);
  });
});
