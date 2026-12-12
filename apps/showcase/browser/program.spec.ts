import { expect, test } from "@playwright/test";

// The program memory's ten keys, and the pair of skip keys that steps through the same
// memory where a panel has no room for ten: each key a finger can find, back and on, and
// round from the last program to the first.
test("the skip keys step through the memory its ten keys choose from", async ({ page }) => {
  await page.goto("/program/");
  const pair = page.getByRole("group", { name: "Milk A programs, by skipping" });
  const next = pair.getByRole("button", { name: /^Next program/ });
  const previous = pair.getByRole("button", { name: /^Previous program/ });
  const display = page.locator("[data-program-display]").first();
  await next.waitFor();
  const shown = async () => Number((await display.textContent())!.slice(0, 2));

  for (const key of [previous, next]) {
    const box = (await key.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(24);
    expect(box.height).toBeGreaterThanOrEqual(24);
  }
  const from = await shown();
  // The pair shows the number of the program in play over its keys, for the eye alone.
  const figure = pair.locator("[data-program-figure] [data-program-number]");
  await expect(figure).toHaveText(String(from).padStart(2, "0"));
  await expect(pair.locator("[data-program-figure]")).toHaveAttribute("aria-hidden", "true");
  await next.click();
  await expect.poll(shown).toBe((from + 1) % 10);
  await expect(figure).toHaveText(String((from + 1) % 10).padStart(2, "0"));
  // The key in play among the ten follows, and the pair's keys say where they lead now.
  await expect(
    page.getByRole("button", { name: new RegExp(`^Program ${(from + 1) % 10}, `) }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(previous).toHaveAccessibleName(new RegExp(`^Previous program, 0${from} `));
  await previous.click();
  await previous.click();
  await expect.poll(shown).toBe((from + 9) % 10);
});
