import { test, expect } from "@playwright/test";

test("shared DJ and Rack links survive reload and history without losing the deck", async ({
  page,
}) => {
  await page.goto("/?library&mode=dj#mix");
  const dj = page.getByRole("button", { name: "DJ", exact: true });
  const rack = page.getByRole("button", { name: "Rack", exact: true });
  const player = page.getByRole("button", { name: "Player", exact: true });
  await expect(dj).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#dj-desk")).toBeVisible();
  await expect(page.locator("#demo")).toHaveAttribute("data-demo", "idle");
  await expect(page).toHaveTitle(/Mleko DJ/);
  await rack.click();
  await expect(page.locator("#rack-view")).toBeVisible();
  await expect(page).toHaveURL(/mode=rack#mix$/);
  expect(new URL(page.url()).searchParams.has("library")).toBe(true);
  await expect(page).toHaveTitle(/Mleko Rack/);
  await page.reload();
  await expect(rack).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#rack-view")).toBeVisible();
  await dj.click();
  await expect(dj).toHaveAttribute("aria-pressed", "true");
  const desk = page.locator("#dj-desk");
  await desk
    .getByLabel("Load track for deck B")
    .setInputFiles(new URL("./fixtures/left-tone.mp3", import.meta.url).pathname);
  await expect(desk).toContainText("left-tone.mp3");
  await player.click();
  await expect(page).toHaveURL(/mode=player#mix$/);
  await expect(page).toHaveTitle(/Mleko Player/);
  await player.click();
  await page.goBack();
  await expect(page).toHaveTitle(/Mleko DJ/);
  await expect(dj).toHaveAttribute("aria-pressed", "true");
  await expect(desk).toContainText("left-tone.mp3");
  await page.goBack();
  await expect(rack).toHaveAttribute("aria-pressed", "true");
  await page.goForward();
  await expect(dj).toHaveAttribute("aria-pressed", "true");
  await expect(desk).toContainText("left-tone.mp3");
  await page.goForward();
  await expect(player).toHaveAttribute("aria-pressed", "true");
});

test("back from a mode returns to the original unqualified Player link", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await expect(page).toHaveURL(/\?mode=dj$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "Player", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
