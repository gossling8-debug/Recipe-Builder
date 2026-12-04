import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { buyPlusMonthly, pasteRecipe, signUp } from "./helpers";

/** Flour in the pantry, in teaspoons (1 cup = 48), or null if it's gone. */
const flour = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem("recipe-builder.pantry") ?? "{}").flour?.qty?.tsp as number | undefined) ?? null);

/** A day key ("2026-12-03") `n` days before today, in the browser's time zone. */
const daysAgo = (page: Page, n: number) =>
  page.evaluate((n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, n);

test("fixing past meals: mark made (with the pantry), undo, move what wasn't made, made on another day", async ({ page }) => {
  await signUp(page, "pastmeals");
  await buyPlusMonthly(page);
  await pasteRecipe(page); // "Pie": 1 cup flour
  const id = decodeURIComponent(page.url().split("#/recipe/")[1]);

  // Planned yesterday, never marked; 2 cups of flour in the pantry.
  const yesterday = await daysAgo(page, 1);
  await page.evaluate(
    ({ id, yesterday }) => {
      localStorage.setItem("recipe-builder.pantry", JSON.stringify({ flour: { key: "flour", name: "flour", qty: { kind: "volume", tsp: 96 }, updatedAt: Date.now() } }));
      localStorage.setItem("recipe-builder.week", JSON.stringify({ days: { [yesterday]: [{ id, scale: 1 }] } }));
    },
    { id, yesterday },
  );
  await page.goto("./#/week");
  await page.reload();

  const past = page.locator(".past-meals");
  await expect(past.locator("summary")).toContainText("1 not marked as made");
  await past.locator("summary").click();
  await expect(past.locator(".past-day h2")).toContainText("Yesterday");
  await expect(past.locator(".past-meal")).toContainText("Not marked");

  // I made it: shows what it would take from the pantry first.
  await past.getByRole("button", { name: "I made it" }).click();
  await expect(past.getByRole("list", { name: "What would change in the pantry" })).toContainText("flour → ≈ 1 cup left");
  await expect(past.getByRole("checkbox", { name: "Also take what it used out of my pantry" })).toBeChecked();
  expect(await flour(page)).toBe(96); // nothing changed yet
  const a11y = await new AxeBuilder({ page }).include(".past-meals").analyze();
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  await past.getByRole("button", { name: "Mark as made" }).click();
  await expect(past.locator(".past-meal")).toContainText("Made ✓");
  await expect(past.locator("summary")).toContainText("All marked");
  expect(await flour(page)).toBe(48);

  // Marked by mistake: undo puts the flour back.
  await past.getByRole("button", { name: "Undo “made”" }).click();
  await expect(past.locator(".past-meal")).toContainText("Not marked");
  expect(await flour(page)).toBe(96);

  // Didn't make it: move it to today. It leaves "Earlier this week" and shows up today.
  await past.getByRole("button", { name: "Didn't make it" }).click();
  await past.getByRole("button", { name: "Today", exact: false }).first().click();
  await expect(page.locator(".past-meals")).toHaveCount(0);
  const week = await page.evaluate(() => JSON.parse(localStorage.getItem("recipe-builder.week")!).days);
  expect(week[yesterday]).toBeUndefined();
  expect(Object.values(week).flat()).toEqual([{ id, scale: 1 }]);

  // On the recipe: "Made it on another day…" (cooked without a plan), taking from the pantry…
  await page.goto(`./#/recipe/${encodeURIComponent(id)}`);
  const notes = page.locator(".my-notes");
  await notes.getByRole("button", { name: "Made it on another day…" }).click();
  await notes.getByLabel("Which day did you make it?").fill(await daysAgo(page, 2));
  await expect(notes.getByRole("list", { name: "What would change in the pantry" })).toContainText("flour");
  await notes.getByRole("button", { name: "Mark as made" }).click();
  await expect(notes.locator(".made-note")).toContainText("Marked as made on");
  expect(await flour(page)).toBe(48);
  // …and History → Remove puts it back.
  await notes.getByRole("button", { name: "History" }).click();
  await notes.locator(".made-history").getByRole("button", { name: "Remove" }).click();
  await expect(notes.locator(".made-note")).toContainText("Put back in the pantry: flour");
  expect(await flour(page)).toBe(96);
});
