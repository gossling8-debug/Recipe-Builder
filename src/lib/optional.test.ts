import { describe, expect, it } from "vitest";
import { isOptional, withOptional } from "./optional";

const ing = (name: string, preparation: string | null = null) => ({ name, preparation });

describe("optional ingredients", () => {
  it("are the ones a recipe calls optional, in the note or the name", () => {
    expect(isOptional(ing("chives", "optional"))).toBe(true);
    expect(isOptional(ing("chives", "minced, optional"))).toBe(true);
    expect(isOptional(ing("chives (optional)"))).toBe(true);
    expect(isOptional(ing("smoked paprika", "Optional, for dusting"))).toBe(true);
    expect(isOptional(ing("chives", "minced"))).toBe(false);
    expect(isOptional(ing("chives"))).toBe(false);
  });

  it("the switch adds the word", () => {
    expect(withOptional("chives", true)).toBe("chives, optional");
    expect(withOptional("chives, minced ", true)).toBe("chives, minced, optional");
    expect(withOptional("chives, optional", true)).toBe("chives, optional"); // already
    expect(withOptional("", true)).toBe("");
  });

  it("and takes it out, keeping the rest of the note tidy", () => {
    expect(withOptional("chives, optional", false)).toBe("chives");
    expect(withOptional("chives, optional, minced", false)).toBe("chives, minced");
    expect(withOptional("chives, minced, optional", false)).toBe("chives, minced");
    expect(withOptional("chives (optional)", false)).toBe("chives");
    expect(withOptional("chives (optional), minced", false)).toBe("chives, minced");
    expect(withOptional("paprika, optional: for dusting", false)).toBe("paprika, for dusting");
    expect(withOptional("paprika, Optional for dusting", false)).toBe("paprika, for dusting");
    expect(withOptional("chives, minced", false)).toBe("chives, minced"); // nothing to take out
    expect(withOptional("chives (optional, for garnish)", false)).toBe("chives (for garnish)");
    expect(withOptional("chives (for garnish, optional)", false)).toBe("chives (for garnish)");
    expect(withOptional("chives (optional garnish)", false)).toBe("chives (garnish)");
    expect(withOptional("chives, optional; minced", false)).toBe("chives, minced");
    expect(withOptional("chives - optional", false)).toBe("chives");
    expect(withOptional("optional chives", false)).toBe("chives");
    for (const t of ["chives, optional", "chives, minced, optional", "chives (optional)", "chives (optional, for garnish)"])
      expect(isOptional(ing(withOptional(t, false)))).toBe(false);
  });

  it("\"not optional\" means the opposite", () => {
    expect(isOptional(ing("yeast", "not optional"))).toBe(false);
    expect(isOptional(ing("yeast", "non-optional"))).toBe(false);
    expect(isOptional(ing("salt (NOT optional)"))).toBe(false);
    expect(withOptional("yeast, not optional", false)).toBe("yeast, not optional");
    expect(withOptional("yeast, not optional", true)).toBe("yeast, not optional, optional"); // the cook's tick wins
    expect(isOptional(ing("yeast", "not optional, optional"))).toBe(true);
    expect(withOptional("yeast, not optional, optional", false)).toBe("yeast, not optional");
  });
});
