import { test, expect, type Page } from "@playwright/test";

// A music server made here for the test, at an address no real one has. It answers a
// login as Navidrome does: right for one username and password, refused for any other.
const server = "http://music.test";
const password = "fixture-password";
const answer = (body: object) => ({
  status: 200,
  contentType: "application/json",
  headers: { "access-control-allow-origin": "*" },
  body: JSON.stringify({
    "subsonic-response": {
      version: "1.16.1",
      type: "navidrome",
      serverVersion: "0.65.0",
      openSubsonic: true,
      ...body,
    },
  }),
});
async function serve(page: Page, asked: Array<string> = []) {
  await page.route(`${server}/rest/**`, (route) => {
    const url = new URL(route.request().url());
    asked.push(url.toString());
    return route.fulfill(
      url.searchParams.get("u") === "dj"
        ? answer({ status: "ok" })
        : answer({ status: "failed", error: { code: 40, message: "Wrong username or password" } }),
    );
  });
}
const kept = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      Object.keys(localStorage)
        .filter((key) => key.startsWith("widmo/library/"))
        // The choice store keeps each value as JSON.
        .map((key) => [key, JSON.parse(localStorage.getItem(key) ?? "null")]),
    ),
  );
async function logIn(page: Page, username: string) {
  await page.getByRole("button", { name: "Music library" }).click();
  await page.getByLabel("Library address").fill("music.test/");
  await page.getByLabel("Library username").fill(username);
  await page.getByLabel("Library password").fill(password);
  await page.getByLabel("Library password").press("Enter");
}
const note = (page: Page) => page.getByRole("group", { name: "Music library" }).getByRole("status");

test("keeps where the library is and who logged in, never the password, and offers them next visit", async ({
  page,
}) => {
  const asked: Array<string> = [];
  await serve(page, asked);
  await page.goto("/");
  await logIn(page, "dj");
  await expect(note(page)).toContainText("navidrome 0.65.0");
  // The password went as a salted token, and is not kept anywhere.
  expect(asked.some((url) => url.includes(password))).toBe(false);
  expect(await kept(page)).toEqual({
    "widmo/library/address": "music.test/",
    "widmo/library/username": "dj",
  });
  expect(
    await page.evaluate(
      (secret) => Object.values(localStorage).some((value) => value.includes(secret)),
      password,
    ),
  ).toBe(false);

  await page.reload();
  await page.getByRole("button", { name: "Music library" }).click();
  await expect(page.getByLabel("Library address")).toHaveValue("music.test/");
  await expect(page.getByLabel("Library username")).toHaveValue("dj");
  await expect(page.getByLabel("Library password")).toHaveValue("");
  await expect(note(page)).toHaveText("Not connected");
});

test("keeps nothing from a login the library refused", async ({ page }) => {
  await serve(page);
  await page.goto("/");
  await logIn(page, "stranger");
  await expect(note(page)).toHaveText("Wrong username or password");
  expect(await kept(page)).toEqual({});
});
