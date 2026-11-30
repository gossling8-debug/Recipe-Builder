import { beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for the browser's saved settings (these tests run without a browser).
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
});
import { addLikings, loadPalate, MAX_LIKINGS, palateLines, removeLiking } from "./palate";

describe("what you like", () => {
  beforeEach(() => localStorage.clear());

  it("adds notes without repeats, and removes them", () => {
    expect(addLikings(["Likes bold heat", "  likes BOLD heat! ", ""], "cardamix", 1).map((l) => l.text)).toEqual(["Likes bold heat"]);
    addLikings(["I don't like cilantro"], "you", 2);
    expect(palateLines()).toEqual(["Likes bold heat", "I don't like cilantro"]);
    removeLiking("Likes bold heat");
    expect(loadPalate()).toEqual([{ text: "I don't like cilantro", from: "you", at: 2 }]);
  });

  it("when full, lets go of the oldest learned notes before the cook's own", () => {
    addLikings(["Mine"], "you", 0);
    addLikings(Array.from({ length: MAX_LIKINGS - 1 }, (_, i) => `Learned ${i}`), "cardamix", 1);
    addLikings(["Newest"], "cardamix", 2);
    const list = palateLines();
    expect(list).toHaveLength(MAX_LIKINGS);
    expect(list[0]).toBe("Mine");
    expect(list).not.toContain("Learned 0");
    expect(list.at(-1)).toBe("Newest");
  });

  it("works in any alphabet: different notes aren't taken for repeats", () => {
    addLikings(["Мне нравится острое"], "you", 1);
    addLikings(["Не люблю кинзу", "мне нравится острое!"], "you", 2);
    expect(palateLines()).toEqual(["Мне нравится острое", "Не люблю кинзу"]);
  });

  it("ignores damaged saved data", () => {
    localStorage.setItem("recipe-builder.palate", JSON.stringify([{ text: "ok", from: "you", at: 1 }, { text: 5 }, "x"]));
    expect(palateLines()).toEqual(["ok"]);
  });
});
