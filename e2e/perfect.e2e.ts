import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { buyPlusMonthly, clearLastAiMessage, lastAiMessage, pasteRecipe, signUp } from "./helpers";

const openFold = async (page: Page, cls: string) => {
  const fold = page.locator(`.${cls}`);
  await fold.locator("summary").click();
  return fold;
};

test("perfect it: suggestions, the new version as try 2, the history, going back, and what you like", async ({ page }) => {
  await signUp(page, "perfect");
  await buyPlusMonthly(page);
  await pasteRecipe(page);
  const title = (await page.locator(".recipe-title").textContent())!;

  // Say what's off; the stand-in AI suggests a proven change and an untested idea.
  const box = await openFold(page, "perfect-fold");
  await box.getByLabel("What would make it better?").fill("a bit dry");
  await clearLastAiMessage();
  await box.getByRole("button", { name: "Get suggestions" }).click();
  await expect(box.getByText("Add melted butter")).toBeVisible({ timeout: 45_000 });
  expect(await lastAiMessage()).toContain("What I'd like to be different: a bit dry");
  await expect(box.locator(".experiment-badge")).toHaveText("Untested idea");
  // The first proven change is ticked; the untested idea is the cook's choice.
  await expect(box.getByRole("checkbox", { name: /Add melted butter/ })).toBeChecked();
  await expect(box.getByRole("checkbox", { name: /miso/ })).not.toBeChecked();
  // What it learned about the cook's taste is shown, not hidden.
  await expect(box.locator(".perfect-learned")).toContainText("Likes a tender, moist crumb");
  const a11y = await new AxeBuilder({ page }).include(".perfect-fold").analyze();
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);

  // The new version: what changes, then keep it.
  await box.getByRole("button", { name: "Make the new version" }).click();
  await expect(box.locator(".diff-added").filter({ hasText: "4 Tbsp butter, melted" })).toBeVisible({ timeout: 45_000 });
  await box.getByRole("button", { name: "Keep this version" }).click();
  await expect(page.locator(".recipe .ingredients")).toContainText("4 Tbsp butter");
  await expect(page.locator(".recipe-title")).toHaveText(title); // the cook's title stays

  // The history: where it started and the change, and going back.
  let tries = await openFold(page, "tries-fold");
  await expect(tries.locator(".try")).toHaveCount(2);
  await expect(tries.locator(".try").first()).toContainText("Perfect it: a bit dry → Add melted butter");
  await expect(tries.locator(".try").last()).toContainText("Where it started");
  await tries.getByRole("button", { name: "Go back to this try" }).click();
  await expect(page.locator(".recipe .ingredients")).not.toContainText("butter");
  tries = await openFold(page, "tries-fold");
  await expect(tries.locator(".try")).toHaveCount(3);
  await expect(tries.locator(".try").first()).toContainText("Went back to where it started");
  // Try 1 is the same as now, so there's nothing to go back to there; try 2 can still be brought back.
  await expect(tries.getByRole("button", { name: "Go back to this try" })).toHaveCount(1);
  // Still there after a reload (saved with the recipe).
  await page.reload();
  tries = await openFold(page, "tries-fold");
  await expect(tries.locator(".try")).toHaveCount(3);

  // Settings → What you like: the learned note, used when Cardamix writes a recipe, and removable.
  await page.goto("./#/settings");
  const palate = page.locator(".palate");
  await expect(palate).toContainText("Likes a tender, moist crumb");
  await page.goto("./#/scan");
  await page.getByRole("tab", { name: "Create" }).click();
  await page.getByPlaceholder(/Crispy-skin salmon/).fill("Banana bread");
  await clearLastAiMessage();
  await page.getByRole("button", { name: "Create recipe" }).click();
  await expect.poll(lastAiMessage, { timeout: 30_000 }).toContain("What I like (a guide to my taste, not a rule): Likes a tender, moist crumb");
  await page.goto("./#/settings");
  await palate.getByRole("button", { name: /Remove/ }).click();
  await expect(palate).toContainText("Nothing yet.");
});

test("a hand edit is kept in the recipe's history, with what the cook said they changed", async ({ page }) => {
  await signUp(page, "edits");
  await pasteRecipe(page);
  // One try: nothing to show yet.
  await expect(page.locator(".tries-fold")).toHaveCount(0);
  await page.getByRole("button", { name: "Edit recipe" }).click();
  await page.getByLabel("Title").fill("Better Pie");
  await page.getByLabel(/What did you change, and why/).fill("new name for the family");
  await page.getByRole("button", { name: "Save changes" }).click();
  const tries = await openFold(page, "tries-fold");
  await expect(tries.locator(".try")).toHaveCount(2);
  await expect(tries.locator(".try").first()).toContainText("new name for the family");
  await tries.getByRole("button", { name: "Changed: title" }).click();
  await expect(tries.locator(".try-changes")).toContainText("Better Pie");
});

test("perfect it: replying when none of the suggestions is right", async ({ page }) => {
  await signUp(page, "perfreply");
  await buyPlusMonthly(page);
  await pasteRecipe(page);

  const box = await openFold(page, "perfect-fold");
  await box.getByLabel("What would make it better?").fill("a bit dry");
  await box.getByRole("button", { name: "Get suggestions" }).click();
  await expect(box.getByText("Add melted butter")).toBeVisible({ timeout: 45_000 });

  // None is quite right: reply, and Cardamix gets the conversation so far with the reply.
  await box.getByLabel("Not quite what you want? Reply to Cardamix").fill("no butter, use oil, and keep the miso optional");
  await clearLastAiMessage();
  await box.getByRole("button", { name: "Send reply" }).click();
  await expect.poll(lastAiMessage, { timeout: 45_000 }).toContain("My reply to your suggestions: no butter, use oil, and keep the miso optional");
  const sent = await lastAiMessage();
  expect(sent).toContain("Me: a bit dry");
  expect(sent).toContain('You suggested "Add melted butter"');
  // The conversation is shown, the reply box is ready for another reply, and suggestions can still be ticked.
  await expect(box.locator(".perfect-thread")).toContainText("You: no butter, use oil, and keep the miso optional");
  await expect(box.getByLabel("Not quite what you want? Reply to Cardamix")).toHaveValue("");
  const a11y = await new AxeBuilder({ page }).include(".perfect-fold").analyze();
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);

  // The new version is written from everything the cook said.
  await clearLastAiMessage();
  await box.getByRole("button", { name: "Make the new version" }).click();
  await expect(box.getByRole("button", { name: "Keep this version" })).toBeVisible({ timeout: 45_000 });
  expect(await lastAiMessage()).toContain("What I wanted to be different: a bit dry; then: no butter, use oil, and keep the miso optional");
});
