import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins for the browser's saved settings and events (these tests run without a browser).
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});
vi.stubGlobal("window", { dispatchEvent: () => true });
import { GUIDE, guideFor, loadPrefs, prefFor, setPref } from "./buyingGuide";
import { syncedName } from "./stateSync";

describe("food buying guide", () => {
  beforeEach(() => store.clear());

  it("finds the guide for fresh foods on the shopping list", () => {
    const id = (name: string) => guideFor(name)?.id ?? null;
    expect(id("bananas")).toBe("banana");
    expect(id("ripe banana")).toBe("banana");
    expect(id("boneless skinless chicken breasts")).toBe("chicken");
    expect(id("ribeye steaks")).toBe("steak");
    expect(id("ground beef")).toBe("groundBeef");
    expect(id("Roma tomatoes")).toBe("tomato");
    expect(id("large eggs")).toBe("eggs");
    expect(id("salmon fillets")).toBe("fish");
    expect(id("ears of corn")).toBe("corn");
    expect(id("red onion")).toBe("onion");
    expect(id("shallots")).toBe("onion");
  });

  it("leaves out things that aren't the fresh food", () => {
    for (const name of [
      "tomato paste", "garlic powder", "chicken broth", "frozen sweet corn kernels", "lemon juice", "corn tortillas",
      "egg noodles", "lemon pepper", "banana chips", "canned tomatoes", "onion powder", "fish sauce", "apple cider vinegar",
      "flour", "olive oil", "banana peppers", "bacon grease", "garlic salt", "onion salt", "green onions",
    ])
      expect(guideFor(name), name).toBeNull();
  });

  it("every food has tips, and every preference has choices", () => {
    const ids = new Set<string>();
    for (const sec of GUIDE)
      for (const it of sec.items) {
        expect(ids.has(it.id), it.id).toBe(false);
        ids.add(it.id);
        expect(it.tips.length, it.id).toBeGreaterThan(0);
        if (it.prefer) expect(it.prefer.choices.length, it.id).toBeGreaterThanOrEqual(2);
      }
  });

  it("remembers the cook's preferences and shows them for the matching item", () => {
    expect(prefFor("bananas", loadPrefs())).toBeNull();
    setPref("banana", "green");
    setPref("groundBeef", "80");
    expect(prefFor("bananas", loadPrefs())).toBe("Green");
    expect(prefFor("ground beef", loadPrefs())).toBe("80/20");
    expect(prefFor("banana chips", loadPrefs())).toBeNull();
    setPref("banana", null);
    expect(prefFor("bananas", loadPrefs())).toBeNull();
    expect(loadPrefs()).toEqual({ groundBeef: "80" });
  });

  it("ignores broken saved preferences", () => {
    store.set("recipe-builder.buyingPrefs", "not json");
    expect(loadPrefs()).toEqual({});
    store.set("recipe-builder.buyingPrefs", "[1,2]");
    expect(loadPrefs()).toEqual({});
  });

  it("preferences follow the cook to their other devices", () => {
    expect(syncedName("recipe-builder.buyingPrefs")).toBe("buyingPrefs");
  });
});
