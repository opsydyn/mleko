import { expect, test, type Page } from "@playwright/test";

// The Rack has one status line: its own strip. The page's line under the rack is put
// away while the Rack is shown, and the strip says what the page says as well as what
// the rack does, whichever spoke last.

const strip = (page: Page) => page.locator("[data-rack-status] [role=status]");
const pageLine = (page: Page) => page.locator("#status");
const toRack = async (page: Page) => {
  await page.goto("/");
  await expect(pageLine(page)).toHaveText("Ready");
  await page.getByRole("button", { name: "Rack", exact: true }).click();
  await expect(pageLine(page)).toHaveText("Rack ready");
};
const milk = [
  "MILKDROP_PRESET_VERSION=201",
  "PSVERSION_COMP=2",
  "[preset00]",
  "fWaveAlpha=0",
  "comp_1=`shader_body { ret=float3(0,1,0); }",
].join("\n");

test("the Rack shows one status line, its own, and it is the one a screen reader hears", async ({
  page,
}) => {
  await toRack(page);
  // That the Rack is up is the strip's own Ready: the page's note of it is not repeated.
  await expect(strip(page)).toHaveText("Ready");
  await expect(strip(page)).toBeVisible();
  await expect(pageLine(page)).toBeHidden();
  // Hidden, the page's line is no longer a live region: the strip is the one that is heard.
  await expect(page.getByRole("status").filter({ hasText: "Rack ready" })).toHaveCount(0);
  // With nothing left in it, the page's foot takes no room under the rack.
  await expect(page.locator("main > footer")).toBeHidden();
  // Back in the Player the page's line is where it was.
  await page.getByRole("button", { name: "Player", exact: true }).click();
  await expect(pageLine(page)).toBeVisible();
});

test("the Rack's strip says what the page says, and then what the rack does, whichever is last", async ({
  page,
}) => {
  await toRack(page);
  // The session's own word: a preset loaded into a Milk.
  await page
    .locator('input[aria-label="Load a preset into Milk C"]')
    .setInputFiles({ name: "plain.milk", mimeType: "text/plain", buffer: Buffer.from(milk) });
  await expect(strip(page)).toHaveText("Milk C loaded plain.milk");
  // The rack's own: a module that cannot be taken out.
  await page.getByRole("button", { name: "Patch and modules" }).click();
  await page.getByRole("button", { name: "Reset rack" }).click();
  await expect(strip(page)).toHaveText(
    "Reset the rack: every module in its first place, nothing patched.",
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  // The Player's: a file chosen at the Track module that it cannot decode.
  await page
    .locator('[data-rack-module="track"]')
    .getByLabel("Load an MP3 into the Track")
    .setInputFiles({ name: "second.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("x") });
  await expect(strip(page)).toHaveText(/^second\.mp3 · /);
  await expect(strip(page)).toHaveText((await pageLine(page).textContent())!);
  // And the rack's again, over it.
  await page.getByRole("button", { name: "Beat out" }).focus();
  await page.keyboard.press("Enter");
  await expect(strip(page)).toHaveText(/^Holding a cable from /);
});

test("pressing Play with no track says why once, in the rack's own words", async ({ page }) => {
  await toRack(page);
  await page
    .locator('[data-rack-module="track"]')
    .getByRole("button", { name: "Resume", exact: true })
    .click();
  await expect(pageLine(page)).toHaveText(
    "No track loaded · Load an MP3 to hear it, or press Demo",
  );
  // The Player's answer to the press is not said over the rack's.
  await page.waitForTimeout(300);
  await expect(strip(page)).toHaveText(
    "No track to play: load an MP3 with the Track module's Load track, or drop one on it.",
  );
});

test("coming back to the Rack, its strip does not repeat what the page said on the last visit", async ({
  page,
}) => {
  await toRack(page);
  await page
    .locator('input[aria-label="Load a preset into Milk C"]')
    .setInputFiles({ name: "plain.milk", mimeType: "text/plain", buffer: Buffer.from(milk) });
  await expect(strip(page)).toHaveText("Milk C loaded plain.milk");
  await page.getByRole("button", { name: "Player", exact: true }).click();
  await expect(pageLine(page)).toBeVisible();
  await page.getByRole("button", { name: "Rack", exact: true }).click();
  await expect(pageLine(page)).toHaveText("Rack ready");
  await expect(strip(page)).toHaveText("Ready");
});
