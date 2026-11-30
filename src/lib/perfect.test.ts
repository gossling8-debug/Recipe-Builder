import { describe, expect, it } from "vitest";
import { applyPrompt, cleanSuggestions, perfectPrompt, type Suggestions } from "./perfect";
import { createPrompt } from "./createRecipe";
import { pantryPrompt } from "./pantryRecipe";

const recipe = {
  title: "Roast Chicken",
  servings: "Serves 4",
  time: "1 hr",
  ingredients: [{ quantity: "1", unit: "Tbsp", name: "salt", preparation: null, section: null }],
  steps: [{ segments: [{ text: "Salt it.", ingredient_index: null, amount: null }] }],
  notes: null,
  tags: [],
  warnings: [],
};

describe("Perfect it", () => {
  it("sends what the cook wants, the recipe, earlier tries and their tastes", () => {
    const p = perfectPrompt({
      request: " too dry ",
      recipe,
      tries: ["Try 1: where it started — rated 3★"],
      likes: ["Likes a crisp skin"],
      loved: ["Lemon Pie"],
      disliked: ["Bland Soup"],
      avoid: ["Dairy"],
      devices: ["Air fryer"],
    });
    expect(p).toContain("What I'd like to be different: too dry");
    expect(p).toContain("Roast Chicken");
    expect(p).toContain("Earlier tries, oldest first:\nTry 1: where it started — rated 3★");
    expect(p).toContain("What I like: Likes a crisp skin");
    expect(p).toContain("Recipes I loved: Lemon Pie");
    expect(p).toContain("Recipes I didn't like: Bland Soup");
    expect(p).toContain("I avoid: Dairy");
    expect(p).toContain("My kitchen also has: Air fryer");
  });

  it("leaves out what it doesn't have", () => {
    const p = perfectPrompt({ request: "x", recipe, tries: [], likes: [], loved: [], disliked: [], avoid: [], devices: [] });
    expect(p).not.toMatch(/Earlier tries|What I like|loved|didn't like|avoid|kitchen/);
  });

  it("asks for exactly the chosen changes", () => {
    const p = applyPrompt(recipe, "too dry", [{ title: "Brine it", what_to_do: "Brine 4 hours in 5% salt water.", why: "", kind: "proven" }], ["Dairy"]);
    expect(p).toContain("1. Brine it: Brine 4 hours in 5% salt water.");
    expect(p).toContain("[0] 1 Tbsp salt");
    expect(p).toContain("I avoid: Dairy");
  });

  it("keeps at most 4 suggestions and one untested idea", () => {
    const s = (title: string, kind: "proven" | "experiment") => ({ title, what_to_do: "do it", why: "because", kind });
    const out = cleanSuggestions({
      read: "r",
      suggestions: [s("A", "experiment"), s("B", "experiment"), s("C", "proven"), s("", "proven"), s("D", "proven"), s("E", "proven"), s("F", "proven")],
      learned: [" Likes heat ", "", "two", "three"],
      safety: "  ",
    } satisfies Suggestions);
    expect(out.suggestions.map((x) => x.title)).toEqual(["A", "C", "D", "E"]);
    expect(out.learned).toEqual(["Likes heat", "two"]);
    expect(out.safety).toBeNull();
  });
});

describe("recipes Cardamix writes use what you like", () => {
  it("adds the line only when there's something", () => {
    expect(createPrompt({ request: "x", people: 2, avoid: [], likes: ["Likes heat"], existingTitles: [] })).toContain("What I like (a guide to my taste, not a rule): Likes heat");
    expect(createPrompt({ request: "x", people: 2, avoid: [], existingTitles: [] })).not.toContain("What I like");
    expect(pantryPrompt({ items: [], avoid: [], people: 2, request: "", likes: ["Likes heat"], existingTitles: [] })).toContain("What I like");
  });
});
