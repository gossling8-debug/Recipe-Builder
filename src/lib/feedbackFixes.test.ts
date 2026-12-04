import { beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for the browser's saved settings (these tests run without a browser).
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
});
import { canSizeIn, commonCanOz, inCans } from "./cans";
import { canNote, hideUseSoon, loadPantry, recordPurchase, savePantry, setItem, useSoon } from "./pantry";
import { parseQty } from "./qty";
import type { ScannedRecipe } from "./schema";
import { impliedIngredients, impliedText } from "./stepIngredients";

beforeEach(() => store.clear());
const oz = (n: number) => ({ kind: "weight" as const, g: n * 28.3495 });

describe("canned food in cans, not just pounds", () => {
  it("finds the can size in what was bought", () => {
    expect(canSizeIn("4 (15 oz) cans")).toBe(15);
    expect(canSizeIn("2 15-oz cans")).toBe(15);
    expect(canSizeIn("1 (14.5 ounce) can")).toBe(14.5);
    expect(canSizeIn("1 (400 g) tin")).toBeCloseTo(14.1, 1);
    expect(canSizeIn("2 lb")).toBeNull();
    expect(canSizeIn("2 (8 oz) blocks")).toBeNull();
  });
  it("knows the usual can size for common canned foods", () => {
    expect(commonCanOz("black beans")).toBe(15);
    expect(commonCanOz("tomato paste")).toBe(6);
    expect(commonCanOz("diced tomatoes")).toBe(14.5);
    expect(commonCanOz("chicken broth")).toBe(14.5);
    expect(commonCanOz("flour")).toBeNull();
  });
  it("turns a weight into cans, to the nearest half", () => {
    expect(inCans("black beans", oz(60))).toBe("about 4 cans (15 oz)");
    expect(inCans("black beans", oz(22))).toBe("about 1½ cans (15 oz)");
    expect(inCans("black beans", oz(15), 15.5)).toBe("about 1 can (15.5 oz)");
    expect(inCans("black beans", parseQty("2 cups")!)).toBeNull(); // not a weight
    expect(inCans("mystery", oz(15))).toBeNull(); // size unknown
  });
  it("the pantry shows cans for canned food, using the size it was bought in", () => {
    recordPurchase("black beans", "4 (15.5 oz) cans", "canned");
    const beans = loadPantry()["black bean"] ?? Object.values(loadPantry())[0];
    expect(beans.canOz).toBe(15.5);
    expect(canNote(beans)).toBe(" · about 4 cans (15.5 oz)");
    // Something not canned (fresh chicken by the pound) gets no can note.
    setItem("chicken", { key: "chicken", name: "chicken", qty: oz(32), updatedAt: 0, storage: "fresh" });
    expect(canNote(loadPantry().chicken)).toBe("");
    // Set to frozen by the cook: no cans, though it was once bought in cans.
    setItem(beans.key, { ...loadPantry()[beans.key], storage: "frozen" });
    expect(canNote(loadPantry()[beans.key])).toBe("");
    // Fresh corn by the pound isn't canned, though corn also comes in cans.
    setItem("corn", { key: "corn", name: "corn", qty: oz(32), updatedAt: 0, storage: "fresh" });
    expect(canNote(loadPantry().corn)).toBe("");
  });
});

describe("the can size it was bought in", () => {
  const corn = () => Object.values(loadPantry()).find((x) => x.name === "sweet corn")!;
  it("comes from the latest purchase; mixed sizes give no count", () => {
    recordPurchase("sweet corn", "1 (15.25 oz) can", "canned");
    expect(corn().canOz).toBe(15.25);
    recordPurchase("sweet corn", "1 (15.25 oz) can", "canned");
    expect(canNote(corn())).toBe(" · about 2 cans (15.3 oz)");
    recordPurchase("sweet corn", "1 (29 oz) can", "canned"); // another size
    expect(corn().canOz).toBeUndefined();
    expect(canNote(corn())).toBe(" · about 4 cans (15.3 oz)"); // the usual corn can, as an estimate
  });
  it("in metric, the size is in grams", () => {
    localStorage.setItem("recipe-builder.units", "metric");
    expect(inCans("chickpeas", oz(28), canSizeIn("2 (400 g) tins"))).toBe("about 2 cans (400 g)");
  });
});

describe("closing a Use soon alert", () => {
  it("hides it for that date only; buying more (a new date) brings it back", () => {
    const useBy = Date.now() - 86_400_000;
    savePantry({ bananas: { key: "bananas", name: "bananas", qty: null, updatedAt: 0, useBy } });
    const bananas = () => Object.values(loadPantry())[0];
    expect(useSoon([]).map((x) => x.item.name)).toEqual(["bananas"]);
    hideUseSoon(bananas());
    expect(useSoon([])).toEqual([]);
    expect(bananas()).toBeDefined(); // still in the pantry
    setItem(bananas().key, { ...bananas(), useBy: Date.now() + 86_400_000 });
    expect(useSoon([]).map((x) => x.item.name)).toEqual(["bananas"]);
  });
});

describe("\"combine all ingredients\": which ones", () => {
  const seg = (text: string, i: number | null = null, amount: string | null = null) => ({ text, ingredient_index: i, amount });
  const ing = (quantity: string, unit: string, name: string) => ({ quantity, unit, name, preparation: null, section: null });
  const recipe: Pick<ScannedRecipe, "ingredients" | "steps"> = {
    ingredients: [ing("1½", "cups", "cauli rice"), ing("12", "oz", "ground beef"), ing("1", "cup", "salsa"), ing("", "", "salt"), ing("3", "Tbsp", "cheese")],
    steps: [
      { segments: [seg("Stir fry "), seg("cauli rice", 0, "1½ cups"), seg(" & "), seg("ground beef", 1, "12 oz"), seg(" until cooked through.")] },
      { segments: [seg("Preheat oven to 400°F.")] },
      { segments: [seg("In a casserole dish, combine all ingredients & top with "), seg("cheese", 4, "3 Tbsp"), seg(".")] },
    ],
  };
  it("lists the ones no step names (not the cheese it names, not the beef already in)", () => {
    expect(impliedIngredients(recipe, 2).map((x) => [x.name, x.amount])).toEqual([
      ["salsa", "1 cup"],
      ["salt", ""],
    ]);
    expect(impliedText(impliedIngredients(recipe, 2, 2))).toBe("2 cups salsa; salt");
  });
  it("only for steps that say so", () => {
    expect(impliedIngredients(recipe, 1)).toEqual([]);
    const say = (text: string) => impliedIngredients({ ...recipe, steps: [{ segments: [seg(text)] }] }, 0).length > 0;
    expect(say("Add the remaining ingredients and stir.")).toBe(true);
    expect(say("Stir in the rest of the ingredients.")).toBe(true);
    expect(say("Mix in everything else.")).toBe(true);
    expect(say("Whisk all the dry ingredients.")).toBe(false); // which are "dry" isn't known
    expect(say("Stir the batter.")).toBe(false);
    // Not putting things together.
    expect(say("Gather all ingredients.")).toBe(false);
    expect(say("Make sure all ingredients are at room temperature.")).toBe(false);
    expect(say("Prepare everything else while the pasta boils.")).toBe(false);
    expect(say("Mix the butter with the remaining ingredients.")).toBe(true);
  });
  it("two \"everything else\" steps don't list the same things twice", () => {
    const r = { ...recipe, steps: [{ segments: [seg("Mix in the remaining ingredients.")] }, { segments: [seg("Fold in everything else.")] }] };
    expect(impliedIngredients(r, 0).length).toBe(5);
    expect(impliedIngredients(r, 1)).toEqual([]);
  });
  it("the rest of a divided ingredient is \"remaining\"; notes show; garnishes are left out", () => {
    const r: typeof recipe = {
      ingredients: [
        { quantity: "1", unit: "cup", name: "sugar", preparation: "divided", section: null },
        ing("2", "", "eggs"),
        { quantity: "1", unit: "(15 oz) can", name: "black beans", preparation: "drained", section: null },
        { quantity: "", unit: "", name: "cilantro", preparation: "for serving", section: null },
      ],
      steps: [
        { segments: [seg("Beat "), seg("sugar", 0, "½ cup (half of the 1 cup)"), seg(" with the "), seg("eggs", 1, "2"), seg(".")] },
        { segments: [seg("Add the remaining ingredients.")] },
      ],
    };
    expect(impliedText(impliedIngredients(r, 1))).toBe("remaining sugar; 1 (15 oz) can black beans, drained");
    // Once a step uses "the remaining" sugar, it's all in.
    const done = { ...r, steps: [...r.steps, { segments: [seg("Top with "), seg("sugar", 0, "remaining")] }] };
    expect(impliedText(impliedIngredients(done, 1))).toBe("1 (15 oz) can black beans, drained");
  });
  it("with sections, only the step's own section; none if it can't be told", () => {
    const r: typeof recipe = {
      ingredients: [
        { ...ing("2", "cups", "flour"), section: "Batter" },
        { ...ing("1", "cup", "milk"), section: "Batter" },
        { ...ing("2", "cups", "powdered sugar"), section: "Frosting" },
        { ...ing("4", "oz", "cream cheese"), section: "Frosting" },
      ],
      steps: [
        { segments: [seg("Combine all ingredients for the batter.")] },
        { segments: [seg("Beat "), seg("cream cheese", 3, "4 oz"), seg(" and add the remaining ingredients.")] },
        { segments: [seg("Combine all ingredients.")] },
      ],
    };
    expect(impliedIngredients(r, 0).map((x) => x.name)).toEqual(["flour", "milk"]);
    expect(impliedIngredients(r, 1).map((x) => x.name)).toEqual(["powdered sugar"]);
    expect(impliedIngredients(r, 2)).toEqual([]); // which section? don't guess
  });
});
