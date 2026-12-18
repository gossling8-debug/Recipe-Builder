import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { buyPlusMonthly, nextReadingCombineAll, pasteRecipe, signUp } from "./helpers";

const axe = async (page: Page, selector: string) => {
  const r = await new AxeBuilder({ page }).include(selector).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
};

test("\"combine all ingredients\" lists which ones, on the recipe and in cooking mode", async ({ page }) => {
  await signUp(page, "combineall");
  await nextReadingCombineAll();
  await pasteRecipe(page);

  const steps = page.locator(".steps > li");
  await expect(steps.nth(0).locator(".step-implied")).toHaveCount(0); // names its ingredient
  const implied = steps.nth(1).locator(".step-implied");
  await expect(implied).toContainText("That's: 1 cup salsa; 2 (15 oz) cans black beans, drained");
  await expect(implied).not.toContainText("cheese"); // the step names it
  await expect(implied).not.toContainText("ground beef"); // already in from step 1
  await expect(page.getByText("Not mentioned in the steps")).toHaveCount(0); // the step covers them now
  await axe(page, ".steps");

  await page.getByRole("button", { name: /Start cooking/ }).click();
  await page.getByRole("button", { name: "Next step" }).click();
  const needs = page.locator(".cook-needs");
  await expect(needs).toContainText("3 Tbsp cheese");
  await expect(needs).toContainText("1 cup salsa");
  await expect(needs).toContainText("2 (15 oz) cans black beans");
});

test("pantry: canned food shown in cans, and a Use soon alert can be closed", async ({ page }) => {
  await signUp(page, "cansoon");
  await buyPlusMonthly(page);
  await page.evaluate(() => {
    const day = 86_400_000;
    localStorage.setItem(
      "recipe-builder.pantry",
      JSON.stringify({
        "black bean": { key: "black bean", name: "black beans", qty: { kind: "weight", g: 60 * 28.3495 }, storage: "canned", updatedAt: Date.now() },
        banana: { key: "banana", name: "bananas", qty: null, useBy: Date.now() - 13 * day, updatedAt: Date.now() },
        "white bread": { key: "white bread", name: "white bread", qty: null, useBy: Date.now() - 12 * day, updatedAt: Date.now() },
      }),
    );
  });
  await page.goto("./#/pantry");
  await page.reload();

  // 60 oz of canned black beans: 3¾ lb, and about 4 cans (the usual 15 oz size).
  await expect(page.locator(".pantry-amount").filter({ hasText: "3¾ lb" })).toContainText("about 4 cans (15 oz)");

  const soon = page.locator(".use-soon");
  await expect(soon.locator("li")).toHaveCount(2);
  await axe(page, ".use-soon");
  await soon.getByRole("button", { name: "Hide the alert for bananas" }).click();
  await expect(soon.locator("li")).toHaveCount(1);
  await expect(soon).not.toContainText("bananas");
  // Still in the pantry; still hidden after a reload.
  await expect(page.locator(".pantry-amount").filter({ hasText: "Some (amount unknown)" })).toHaveCount(2);
  await page.reload();
  await expect(page.locator(".use-soon li")).toHaveCount(1);
  await expect(page.locator(".use-soon")).toContainText("white bread");
});

test("an ingredient can be marked optional: shown on the recipe and labelled on the shopping list", async ({ page }) => {
  await signUp(page, "optional");
  await pasteRecipe(page);
  await page.getByRole("button", { name: "Edit recipe" }).click();
  const tick = page.getByRole("checkbox", { name: "Optional for flour", exact: true });
  await expect(tick).not.toBeChecked();
  await tick.check();
  await expect(page.getByLabel("Ingredient", { exact: true })).toHaveValue("flour, optional");
  await axe(page, ".edit-list");
  // Unticking takes the word back out.
  await tick.uncheck();
  await expect(page.getByLabel("Ingredient", { exact: true })).toHaveValue("flour");
  await tick.check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".recipe .ingredients")).toContainText("flour, optional");

  await page.getByRole("button", { name: "Add to shopping list" }).click();
  await page.goto("./#/shopping");
  const row = page.locator(".shop-row").filter({ hasText: "flour" });
  await expect(row.locator(".shop-optional")).toHaveText("optional");
});

test("food buying guide on the shopping list: how to pick an item, and the cook's saved preference", async ({ page }) => {
  await signUp(page, "buyguide");
  await pasteRecipe(page);
  await page.getByRole("button", { name: "Edit recipe" }).click();
  await page.getByLabel("Ingredient", { exact: true }).fill("bananas");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Add to shopping list" }).click();
  await page.goto("./#/shopping");

  const row = page.locator(".shop-row").filter({ hasText: "bananas" });
  await expect(row.locator(".shop-pref")).toHaveCount(0);
  // "How to pick" opens the guide at bananas.
  await row.getByRole("button", { name: "How to pick bananas" }).click();
  const bananas = page.locator("#guide-banana");
  await expect(page.locator(".buying-guide")).toHaveAttribute("open", "");
  await expect(bananas).toHaveAttribute("open", "");
  await expect(bananas.locator(".guide-tips")).toBeVisible();
  await axe(page, ".buying-guide");

  await bananas.getByRole("radio", { name: "Green" }).check();
  await expect(row.locator(".shop-pref")).toHaveText("You like: Green");
  await expect(bananas.locator("summary")).toContainText("You like: Green");

  // Kept after a reload (and synced to the cook's other devices).
  await page.reload();
  await expect(page.locator(".shop-row").filter({ hasText: "bananas" }).locator(".shop-pref")).toHaveText("You like: Green");
  // Changing your mind: no preference takes the note away.
  await page.locator(".buying-guide > summary").click();
  await page.locator("#guide-banana > summary").click();
  await page.locator("#guide-banana").getByRole("radio", { name: "No preference" }).check();
  await expect(page.locator(".shop-row").filter({ hasText: "bananas" }).locator(".shop-pref")).toHaveCount(0);
});

test("after adding a recipe, someone in a cookbook is asked about it on the recipe's page", async ({ page }) => {
  await signUp(page, "bookask");
  await page.goto("./#/family");
  await page.getByRole("button", { name: "New cookbook" }).click();
  await page.getByLabel("Cookbook name").fill("Smith Family");
  await page.getByLabel("Your name, as others will see it").fill("Sam");
  await page.getByRole("button", { name: "Create cookbook" }).click();
  await expect(page.getByText("Smith Family").first()).toBeVisible({ timeout: 15_000 });

  // The recipe opens straight away; the question appears over it.
  await pasteRecipe(page);
  const ask = page.getByRole("dialog", { name: "Add to a cookbook" });
  await expect(ask).toBeVisible({ timeout: 15_000 });
  await expect(ask).toContainText("Smith Family");
  await axe(page, ".add-to-book");
  await ask.getByRole("checkbox", { name: "Smith Family" }).check();
  await ask.getByRole("button", { name: "Add to 1 cookbook" }).click();
  await expect(ask).toBeHidden({ timeout: 15_000 });
  await expect(page.locator(".recipe-title")).toBeVisible();

  // Asked once: coming back to the recipe doesn't ask again.
  await page.reload();
  await expect(page.locator(".recipe-title")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Add to a cookbook" })).toHaveCount(0);
});
