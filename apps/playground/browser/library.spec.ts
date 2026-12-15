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

// A library of songs made here: it finds those whose title holds what was typed, and
// sends a page of them from where it is asked to start, as a server does.
type Song = {
  id: string;
  isDir: false;
  title: string;
  artist?: string;
  album?: string;
  year?: number;
  suffix?: string;
};
async function hold(page: Page, songs: ReadonlyArray<Song>, searched: Array<string> = []) {
  await serve(page);
  await page.route(`${server}/rest/search3**`, (route) => {
    const asked = new URL(route.request().url()).searchParams;
    const query = (asked.get("query") ?? "").toLowerCase();
    const from = Number(asked.get("songOffset") ?? 0);
    searched.push(query);
    return route.fulfill(
      answer({
        status: "ok",
        searchResult3: {
          song: songs
            .filter((song) => song.title.toLowerCase().includes(query))
            .slice(from, from + Number(asked.get("songCount") ?? 20)),
        },
      }),
    );
  });
}
const screen = (page: Page) => page.getByRole("group", { name: "Music library" });
const lines = (page: Page) => page.getByRole("grid", { name: "Tracks" }).locator("tr[data-id]");
const titles = (page: Page) => lines(page).locator("td:first-child").allInnerTexts();
const few: ReadonlyArray<Song> = [
  {
    id: "s1",
    isDir: false,
    title: "Tone 440",
    artist: "Fixture Artist",
    year: 2026,
    suffix: "flac",
  },
  { id: "s2", isDir: false, title: "Long Sweep", album: "Sweeps", year: 1998 },
  { id: "s3", isDir: false, title: "afterglow", artist: "Halden" },
];

test("lists the library's tracks on connecting, and searches as the words are typed", async ({
  page,
}) => {
  const searched: Array<string> = [];
  await hold(page, few, searched);
  await page.goto("/?library");
  await logIn(page, "dj");
  // Nothing was typed, and the listener is shown what there is.
  await expect(note(page)).toHaveText("navidrome 0.65.0 · 3 tracks");
  await expect(lines(page)).toHaveCount(3);
  expect(searched).toEqual([""]);
  // The login has done its work, and is put away behind its key.
  await expect(page.getByLabel("Library address")).toHaveCount(0);

  // No Enter: the search is made once the typing stops.
  const search = page.getByLabel("Search the library");
  await search.fill("sweep");
  await expect(note(page)).toHaveText("navidrome 0.65.0 · 1 track");
  await expect(lines(page)).toHaveCount(1);
  await search.fill("");
  await expect(note(page)).toHaveText("navidrome 0.65.0 · 3 tracks");
  expect(searched).toEqual(["", "sweep", ""]);
});

test("pages through a library that holds more tracks than a page lists", async ({ page }) => {
  await hold(
    page,
    Array.from({ length: 120 }, (_, at) => ({
      id: `n${at}`,
      isDir: false as const,
      title: at === 119 ? "Long Sweep" : `Tone ${at}`,
    })),
  );
  await page.goto("/?library");
  await logIn(page, "dj");
  const previous = page.getByRole("button", { name: "Previous page" });
  const next = page.getByRole("button", { name: "Next page" });
  await expect(note(page)).toHaveText("navidrome 0.65.0 · tracks 1–50 · more follow");
  await expect(lines(page)).toHaveCount(50);
  await expect(previous).toBeDisabled();

  await next.click();
  await expect(note(page)).toHaveText("navidrome 0.65.0 · tracks 51–100 · more follow");
  await expect(lines(page).first()).toContainText("Tone 50");
  // The last page knows how many there were.
  await next.click();
  await expect(note(page)).toHaveText("navidrome 0.65.0 · tracks 101–120 of 120");
  await expect(lines(page)).toHaveCount(20);
  await expect(next).toBeDisabled();

  await previous.click();
  await expect(note(page)).toHaveText("navidrome 0.65.0 · tracks 51–100 · more follow");
  await previous.click();
  await expect(note(page)).toHaveText("navidrome 0.65.0 · tracks 1–50 · more follow");
  await expect(lines(page).first()).toContainText("Tone 0");

  // This library's search takes no order, so the table orders the page it holds and says
  // so, and there is nothing to filter by.
  await page.getByRole("columnheader", { name: "Title" }).getByRole("button").click();
  await expect(note(page)).toHaveText(
    "navidrome 0.65.0 · tracks 1–50 · more follow · ordered within this page",
  );
  await expect(screen(page).getByRole("group", { name: "Filters" })).toHaveCount(0);

  // A new search starts from its first page, and one that finds all there is says how many.
  await next.click();
  await page.getByLabel("Search the library").fill("sweep");
  await expect(note(page)).toHaveText("navidrome 0.65.0 · 1 track");
  await expect(previous).toBeDisabled();
});

test("orders the table by the column whose heading is pressed, and back the other way", async ({
  page,
}) => {
  await hold(page, few);
  await page.goto("/?library");
  await logIn(page, "dj");
  await expect(lines(page)).toHaveCount(3);
  // As the library gave them, until a heading is pressed.
  expect(await titles(page)).toEqual(["Tone 440", "Long Sweep", "afterglow"]);
  const heading = (name: string) => page.getByRole("columnheader", { name });

  await heading("Title").getByRole("button").click();
  await expect(heading("Title")).toHaveAttribute("aria-sort", "ascending");
  // Without regard to case.
  expect(await titles(page)).toEqual(["afterglow", "Long Sweep", "Tone 440"]);
  await heading("Title").getByRole("button").click();
  await expect(heading("Title")).toHaveAttribute("aria-sort", "descending");
  expect(await titles(page)).toEqual(["Tone 440", "Long Sweep", "afterglow"]);

  // A track that names no year stands last.
  await heading("Year").getByRole("button").click();
  await expect(heading("Title")).toHaveAttribute("aria-sort", "none");
  expect(await titles(page)).toEqual(["Long Sweep", "Tone 440", "afterglow"]);
});

test("picks a line with a press or the arrow keys, says what is known of it, and asks for it on Enter", async ({
  page,
}) => {
  await hold(page, few);
  await page.goto("/?library");
  await logIn(page, "dj");
  const picked = page.getByRole("group", { name: "Picked track" });
  const load = page.getByRole("button", { name: "Load the picked track" });
  await expect(lines(page)).toHaveCount(3);
  await expect(load).toBeDisabled();

  await lines(page).nth(0).click();
  await expect(lines(page).nth(0)).toHaveAttribute("aria-selected", "true");
  await expect(picked).toContainText("Tone 440");
  await expect(picked).toContainText("Fixture Artist");
  await expect(picked).toContainText("FLAC");
  await expect(load).toBeEnabled();

  // The arrows move the pick, and the keyboard's focus with it.
  await page.keyboard.press("ArrowDown");
  await expect(lines(page).nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(lines(page).nth(1)).toBeFocused();
  await expect(picked).toContainText("Sweeps");
  await page.keyboard.press("End");
  await expect(lines(page).nth(2)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(lines(page).nth(2)).toBeFocused();
  await page.keyboard.press("Home");
  await expect(lines(page).nth(0)).toHaveAttribute("aria-selected", "true");

  // Enter asks for the track, and so does a second press on its line.
  await page.keyboard.press("Enter");
  await expect(lines(page).nth(0)).toHaveAttribute("aria-current", "true");
  await lines(page).nth(1).dblclick();
  await expect(lines(page).nth(1)).toHaveAttribute("aria-current", "true");
  await expect(lines(page).nth(0)).not.toHaveAttribute("aria-current", "true");
});

test("says a library with no tracks is empty, and a search that found none had no matches", async ({
  page,
}) => {
  await serve(page);
  await page.goto("/?library");
  await logIn(page, "dj");
  // Nothing was asked for and nothing came back: there is nothing to find.
  await expect(note(page)).toHaveText("navidrome 0.65.0 · 0 tracks");
  await expect(screen(page).getByText("The library is empty")).toBeVisible();
  await expect(screen(page).getByText("No matches")).toHaveCount(0);

  await page.getByLabel("Search the library").fill("sweep");
  await expect(screen(page).getByText("No matches")).toBeVisible();
  await expect(screen(page).getByText("The library is empty")).toHaveCount(0);
});

test("shows the login again behind its key, and is closed by its own key or Escape", async ({
  page,
}) => {
  await hold(page, few);
  await page.goto("/?library");
  await logIn(page, "dj");
  await expect(lines(page)).toHaveCount(3);
  await expect(page.getByLabel("Library address")).toHaveCount(0);
  await page.getByRole("button", { name: "Library login" }).click();
  await expect(page.getByLabel("Library address")).toHaveValue("music.test/");
  await page.getByRole("button", { name: "Library login" }).click();
  await expect(page.getByLabel("Library address")).toHaveCount(0);

  await page.getByRole("button", { name: "Close the library" }).click();
  await expect(screen(page)).toBeHidden();
  // What was found is still there when it is opened again.
  await page.getByRole("button", { name: "Music library" }).click();
  await expect(lines(page)).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(screen(page)).toBeHidden();
});

test("stands as the Player's display, with the transport in reach under it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto("/?probe&clock=manual&library");
  await expect(page.getByRole("status").first()).toHaveText("Ready");
  await page.getByRole("button", { name: "Music library" }).click();
  await expect(screen(page)).toBeVisible();
  // It has most of the window's height, and nothing of the page is pushed out of it.
  const box = (await screen(page).boundingBox())!;
  expect(box.height).toBeGreaterThan(400);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(860);
  // The waveform and the line for what is playing make room; the screen says it itself.
  await expect(page.getByRole("slider", { name: /^Track position/ })).toBeHidden();
  await expect(screen(page).getByText("No track loaded")).toBeVisible();

  // One press on a transport key, where the pointer is: it is taken, and the screen stays.
  const tick = () => page.evaluate(() => window.mlekoGraph.stats().tick);
  const before = await tick();
  const step = (await page.getByRole("button", { name: "Step", exact: true }).boundingBox())!;
  await page.mouse.click(step.x + step.width / 2, step.y + step.height / 2);
  expect(await tick()).toBe(before + 1);
  await expect(screen(page)).toBeVisible();

  await page.getByRole("button", { name: "Close the library" }).click();
  await expect(page.getByRole("slider", { name: /^Track position/ })).toBeVisible();
});

test("a control pressed while the setup panel is open is pressed, and the panel is put away", async ({
  page,
}) => {
  await page.goto("/?library");
  await expect(page.getByRole("status").first()).toHaveText("Ready");
  const panel = page.getByRole("group", { name: "Player setup" });
  const key = page
    .getByRole("group", { name: "Programs", exact: true })
    .getByRole("button", { name: /^Program 5, / });
  await page.getByRole("button", { name: "Player setup" }).click();
  await expect(panel).toBeVisible();
  // One press, where the pointer is: it reaches the key, and is not spent on the panel.
  const box = (await key.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(key).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toBeHidden();
});
