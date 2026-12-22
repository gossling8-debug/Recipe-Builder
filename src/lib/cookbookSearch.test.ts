import { describe, expect, it, vi } from "vitest";
import { loadCookbookEntries, searchCookbooks, type CookbookEntry } from "./cookbookSearch";

const family = vi.hoisted(() => ({ myCookbooks: vi.fn(), bookRecipes: vi.fn() }));
vi.mock("./family", () => family);
import type { SavedRecipe, ScannedRecipe } from "./schema";

const ing = (name: string) => ({ quantity: "1", unit: "cup", name, preparation: null, section: null });
const scanned = (title: string, names: string[]): ScannedRecipe => ({
  title, servings: null, time: null, ingredients: names.map(ing), steps: [], notes: null, tags: [], warnings: [],
});
const mine = (id: string, title: string, names: string[]): SavedRecipe => ({ ...scanned(title, names), id, createdAt: 1, photos: [] }) as SavedRecipe;
const entry = (bookId: string, bookName: string, docId: string, r: ScannedRecipe, by = "gran", sourceId = docId): CookbookEntry => ({
  book: { id: bookId, name: bookName },
  item: { id: docId, recipe: r, sharedBy: by, sharedByName: by === "me" ? "Me" : "Grandma", sharedAt: 1, sourceId },
});

describe("searching your cookbooks from Recipes", () => {
  const bread = scanned("Banana Bread", ["ripe bananas", "flour", "sugar", "eggs"]);
  const myPie = mine("p1", "Apple Pie", ["apples", "flour", "butter", "sugar"]);

  it("finds matching cookbook recipes, says which cookbook, and shows the matching ingredients", () => {
    const hits = searchCookbooks([entry("b1", "Grandma's Kitchen", "d1", bread)], [myPie], "me", "banana", "all");
    expect(hits).toEqual([
      { bookId: "b1", docId: "d1", title: "Banana Bread", books: ["Grandma's Kitchen"], sharedByName: "Grandma", byMe: false, ingredientHits: ["1 cup ripe bananas"] },
    ]);
    expect(searchCookbooks([entry("b1", "Grandma's Kitchen", "d1", bread)], [myPie], "me", "chocolate", "all")).toEqual([]);
    expect(searchCookbooks([entry("b1", "Grandma's Kitchen", "d1", bread)], [myPie], "me", "  ", "all")).toEqual([]);
  });

  it("follows the search's name / ingredient choice", () => {
    const e = [entry("b1", "Kitchen", "d1", bread)];
    expect(searchCookbooks(e, [], "me", "sugar", "name")).toEqual([]);
    expect(searchCookbooks(e, [], "me", "sugar", "ingredient")).toHaveLength(1);
  });

  it("leaves out recipes you already have: the one you shared, or a copy of it", () => {
    const sharedByMe = entry("b1", "Kitchen", "d2", scanned("Apple Pie", ["apples", "flour", "butter", "sugar"]), "me", "p1");
    const othersCopy = entry("b1", "Kitchen", "d3", scanned("Apple Pie", ["apples", "flour", "butter", "sugar"]), "gran", "g9");
    expect(searchCookbooks([sharedByMe, othersCopy], [myPie], "me", "pie", "all")).toEqual([]);
    // Shared before you changed your own (different name and ingredients now): still yours, left out.
    const older = entry("b1", "Kitchen", "d4", scanned("Grandpa's Pie", ["pears", "honey"]), "me", "p1");
    expect(searchCookbooks([older], [myPie], "me", "pie", "all")).toEqual([]);
    // Once your own one is gone, the cookbook's copy is found (and says you shared it).
    const hits = searchCookbooks([sharedByMe], [], "me", "pie", "all");
    expect(hits.map((h) => [h.title, h.byMe])).toEqual([["Apple Pie", true]]);
  });

  it("lists a recipe shared to several cookbooks once, naming each cookbook", () => {
    const hits = searchCookbooks([entry("b1", "Kitchen", "d1", bread, "gran", "g1"), entry("b2", "Holidays", "d7", bread, "gran", "g1")], [], "me", "bread", "all");
    expect(hits).toHaveLength(1);
    expect(hits[0].books).toEqual(["Kitchen", "Holidays"]);
    expect([hits[0].bookId, hits[0].docId]).toEqual(["b1", "d1"]);
  });

  it("doesn't hide a cookbook recipe behind a recipe of yours that this search doesn't find", () => {
    // Shared before you changed your own pie into something else; searching for the old one finds it.
    const older = entry("b1", "Kitchen", "d4", scanned("Grandpa's Pie", ["pears", "honey"]), "me", "p1");
    expect(searchCookbooks([older], [myPie], "me", "pears", "all").map((h) => h.title)).toEqual(["Grandpa's Pie"]);
    // Grandma's bread, close to your muffins: searching "bread" doesn't find your muffins, so hers shows.
    const muffins = mine("m1", "Banana Muffins", ["ripe bananas", "flour", "sugar", "eggs"]);
    expect(searchCookbooks([entry("b1", "Kitchen", "d1", bread)], [muffins], "me", "bread", "name").map((h) => h.title)).toEqual(["Banana Bread"]);
  });

  it("finds recipes by who shared them, as the cookbook's own search does", () => {
    expect(searchCookbooks([entry("b1", "Kitchen", "d1", bread)], [], "me", "grandma", "all").map((h) => h.title)).toEqual(["Banana Bread"]);
  });
});

describe("loading your cookbooks to search", () => {
  const bread = scanned("Banana Bread", ["bananas"]);
  it("keeps the cookbooks that loaded when one can't be read", async () => {
    family.myCookbooks.mockResolvedValue([{ id: "b1", name: "Kitchen" }, { id: "b2", name: "Gone" }]);
    family.bookRecipes.mockImplementation(async (id: string) => {
      if (id === "b2") throw new Error("permission-denied");
      return [entry("b1", "Kitchen", "d1", bread).item];
    });
    const { entries, missed } = await loadCookbookEntries();
    expect(entries.map((e) => [e.book.name, e.item.recipe.title])).toEqual([["Kitchen", "Banana Bread"]]);
    expect(missed).toBe(1);
  });
  it("fails when no cookbook could be read (so the page can say so and try again)", async () => {
    family.myCookbooks.mockResolvedValue([{ id: "b1", name: "Kitchen" }]);
    family.bookRecipes.mockRejectedValue(new Error("offline"));
    await expect(loadCookbookEntries()).rejects.toThrow("offline");
    family.myCookbooks.mockResolvedValue([]);
    await expect(loadCookbookEntries()).resolves.toEqual({ entries: [], missed: 0 });
  });
  it("skips a cookbook recipe that isn't a whole recipe instead of breaking search", async () => {
    family.myCookbooks.mockResolvedValue([{ id: "b1", name: "Kitchen" }]);
    const ok = entry("b1", "Kitchen", "d1", bread).item;
    const broken = { ...ok, id: "d2", recipe: { title: "Soup" } };
    const noRecipe = { ...ok, id: "d3", recipe: undefined };
    family.bookRecipes.mockResolvedValue([ok, broken, noRecipe]);
    const { entries } = await loadCookbookEntries();
    expect(entries.map((e) => e.item.id)).toEqual(["d1"]);
    expect(() => searchCookbooks(entries, [], "me", "soup", "all")).not.toThrow();
  });
});
