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
        ? // The Player lists the library as soon as it is in, and this one holds no songs.
          answer({ status: "ok", ...(url.pathname.endsWith("/search3") && { searchResult3: {} }) })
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
  await page.goto("/?library");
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

test("offers the library only where the address asks for it", async ({ page }) => {
  // With no flag the Player is as it was before there was a library.
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Player setup" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Music library" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Music library" })).toHaveCount(0);
  await expect(page.getByLabel("Library address")).toHaveCount(0);
  await expect(page.locator(".player-wave-hint")).toHaveText(
    "Open an MP3, or press Demo to hear a mix",
  );

  await page.goto("/?library");
  await expect(page.getByRole("button", { name: "Music library" })).toBeVisible();
  await expect(page.locator(".player-wave-hint")).toHaveText(
    "Open an MP3, WAV or FLAC, pick one from Library, or press Demo",
  );
  await page.getByRole("button", { name: "Music library" }).click();
  await expect(page.getByLabel("Library address")).toBeVisible();
});

test("keeps nothing from a login the library refused", async ({ page }) => {
  await serve(page);
  await page.goto("/?library");
  await logIn(page, "stranger");
  await expect(note(page)).toHaveText("Wrong username or password");
  expect(await kept(page)).toEqual({});
});

test("lists the library's tracks on connecting, and again when the search is emptied", async ({
  page,
}) => {
  const songs = [
    { id: "s1", isDir: false, title: "Tone 440", artist: "Fixture Artist" },
    { id: "s2", isDir: false, title: "Long Sweep" },
  ];
  const searched: Array<string> = [];
  await serve(page);
  // The library holds two songs, and finds those whose title holds what was typed.
  await page.route(`${server}/rest/search3**`, (route) => {
    const query = new URL(route.request().url()).searchParams.get("query") ?? "";
    searched.push(query);
    return route.fulfill(
      answer({
        status: "ok",
        searchResult3: {
          song: songs.filter((song) => song.title.toLowerCase().includes(query.toLowerCase())),
        },
      }),
    );
  });
  await page.goto("/?library");
  await logIn(page, "dj");
  // Nothing was typed, and the listener is shown what there is.
  const results = page.getByRole("list", { name: "Search results" });
  await expect(note(page)).toHaveText("navidrome 0.65.0 · 2 tracks");
  await expect(results.getByRole("button")).toHaveCount(2);
  expect(searched).toEqual([""]);

  const search = page.getByLabel("Search the library");
  await search.fill("sweep");
  await search.press("Enter");
  await expect(note(page)).toHaveText("navidrome 0.65.0 · 1 track");
  await search.fill("");
  await search.press("Enter");
  await expect(note(page)).toHaveText("navidrome 0.65.0 · 2 tracks");
  expect(searched).toEqual(["", "sweep", ""]);
});

test("says so when the library holds more tracks than it listed", async ({ page }) => {
  const songs = Array.from({ length: 60 }, (_, at) => ({
    id: `n${at}`,
    isDir: false,
    title: at === 59 ? "Long Sweep" : `Tone ${at}`,
  }));
  await serve(page);
  // As a server does: those whose title holds what was typed, and no more than were asked for.
  await page.route(`${server}/rest/search3**`, (route) => {
    const asked = new URL(route.request().url()).searchParams;
    const query = (asked.get("query") ?? "").toLowerCase();
    return route.fulfill(
      answer({
        status: "ok",
        searchResult3: {
          song: songs
            .filter((song) => song.title.toLowerCase().includes(query))
            .slice(0, Number(asked.get("songCount") ?? 20)),
        },
      }),
    );
  });
  await page.goto("/?library");
  await logIn(page, "dj");
  const results = page.getByRole("list", { name: "Search results" });
  await expect(note(page)).toHaveText("navidrome 0.65.0 · first 50 tracks, search for others");
  await expect(results.getByRole("button")).toHaveCount(50);

  // A search that finds all there is says how many, as before.
  const search = page.getByLabel("Search the library");
  await search.fill("sweep");
  await search.press("Enter");
  await expect(note(page)).toHaveText("navidrome 0.65.0 · 1 track");
});

test("says a library with no tracks is empty, and a search that found none had no matches", async ({
  page,
}) => {
  await serve(page);
  await page.goto("/?library");
  const panel = page.getByRole("group", { name: "Music library" });
  await logIn(page, "dj");
  // Nothing was asked for and nothing came back: there is nothing to find.
  await expect(note(page)).toHaveText("navidrome 0.65.0 · 0 tracks");
  await expect(panel.getByText("The library is empty")).toBeVisible();
  await expect(panel.getByText("No matches")).toHaveCount(0);

  const search = page.getByLabel("Search the library");
  await search.fill("sweep");
  // Typing is not searching: the list still speaks of the search that was answered.
  await expect(panel.getByText("The library is empty")).toBeVisible();
  await search.press("Enter");
  await expect(panel.getByText("No matches")).toBeVisible();
  await expect(panel.getByText("The library is empty")).toHaveCount(0);
});

test("a control pressed while a panel is open is pressed, and the panel is put away", async ({
  page,
}) => {
  await page.goto("/?library");
  await expect(page.getByRole("status").first()).toHaveText("Ready");
  // The library's panel, then the setup's: each takes a program key of its own.
  for (const [name, program] of [
    ["Music library", 3],
    ["Player setup", 5],
  ] as const) {
    const panel = page.getByRole("group", { name });
    const key = page
      .getByRole("group", { name: "Programs", exact: true })
      .getByRole("button", { name: new RegExp(`^Program ${program}, `) });
    await page.getByRole("button", { name }).click();
    await expect(panel).toBeVisible();
    // One press, where the pointer is: it reaches the key, and is not spent on the panel.
    const box = (await key.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(key).toHaveAttribute("aria-pressed", "true");
    await expect(panel).toBeHidden();
  }
});
