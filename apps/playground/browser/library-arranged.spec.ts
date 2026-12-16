import { test, expect, type Page } from "@playwright/test";

// One of Mleko's own servers, made here for the test, that orders, filters and counts
// its list as infra/server does (docs/adr/0025-ordering-filtering-and-counting-the-list.md).
// The Player asks it for an order and shows what comes back; it orders nothing itself.
const server = "http://mleko.test";
const key = "mleko_fixture";

type Held = {
  id: string;
  title: string;
  year?: string;
  genre?: string;
  contentType: string;
  picture?: string;
  seconds?: number;
};
// Two covers between all the tracks that have one, as the tracks of two albums would.
const covers = ["a", "b"].map((each) => `sha256-${each.repeat(64)}`);
// The smallest picture there is: one dot.
const dot = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
// A hundred and thirty tracks. The later a title stands, the older its year, so the
// oldest track is on the last page by title and on the first by year.
const held: ReadonlyArray<Held> = Array.from({ length: 130 }, (_, at) => ({
  id: `t${at}`,
  title: `Track ${String(at).padStart(3, "0")}`,
  // Every tenth says nothing of its year or genre, and has no picture and no length.
  ...(at % 10 === 9
    ? {}
    : {
        year: String(2100 - at),
        genre: at % 3 === 0 ? "Techno" : "Ambient",
        picture: covers[at % 2]!,
        // A minute, and a second more for each track after the first.
        seconds: 60 + at,
      }),
  contentType: at % 2 === 0 ? "audio/flac" : "audio/mpeg",
}));
const formats: Record<string, string> = { "audio/flac": "flac", "audio/mpeg": "mp3" };
const keyOf = (track: Held, sort: string) =>
  sort === "year"
    ? track.year && Number(track.year)
    : sort === "genre"
      ? track.genre?.toLowerCase()
      : sort === "format"
        ? formats[track.contentType]
        : sort === "title"
          ? track.title.toLowerCase()
          : sort === "length"
            ? track.seconds
            : undefined;

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, range, content-type, traceparent, b3",
};
const json = (body: object, status = 200) => ({
  status,
  contentType: "application/json",
  headers: cors,
  body: JSON.stringify(body),
});
const tally = (said: (track: Held) => string | undefined) => {
  const counted = new Map<string, number>();
  for (const track of held) {
    const value = said(track);
    if (value !== undefined) counted.set(value, (counted.get(value) ?? 0) + 1);
  }
  return [...counted].toSorted().map(([value, tracks]) => ({ value, tracks }));
};

/** Serves the list and its pictures, and notes what each request for either asked. */
async function serve(
  page: Page,
  asked: Array<string>,
  pictured: Array<string> = [],
  // `bare` is a library whose files carry no pictures.
  { bare = false }: { bare?: boolean } = {},
) {
  await page.route(`${server}/**`, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.headers()["authorization"] !== `Bearer ${key}`)
      return route.fulfill(json({ mleko: { asks: "key" } }, 401));
    if (url.pathname === "/")
      return route.fulfill(json({ mleko: { id: "test", name: "mleko test" } }));
    if (url.pathname === "/facets")
      return route.fulfill(
        json({
          genres: tally((track) => track.genre),
          years: tally((track) => track.year),
          formats: tally((track) => formats[track.contentType]),
        }),
      );
    if (url.pathname.startsWith("/pictures/")) {
      pictured.push(url.pathname.slice(10));
      return route.fulfill({ status: 200, contentType: "image/png", headers: cors, body: dot });
    }
    if (url.pathname !== "/tracks")
      return route.fulfill({ status: 404, headers: cors, body: "Not found" });
    const wanted = url.searchParams;
    asked.push(wanted.toString());
    const [sort, down] = [wanted.get("sort") ?? "title", wanted.get("order") === "desc"];
    const text = (wanted.get("search") ?? "").toLowerCase();
    const matching = held
      .filter((track) => track.title.toLowerCase().includes(text))
      .filter((track) => !wanted.has("genre") || track.genre === wanted.get("genre"))
      .filter((track) => !wanted.has("year") || track.year === wanted.get("year"))
      .filter(
        (track) => !wanted.has("format") || formats[track.contentType] === wanted.get("format"),
      )
      .toSorted((a, b) => {
        const [left, right] = [keyOf(a, sort), keyOf(b, sort)];
        // A track that says nothing in the column is last, whichever way the list runs.
        if (left === undefined || right === undefined)
          return (
            Number(left === undefined) - Number(right === undefined) ||
            a.title.localeCompare(b.title)
          );
        return left === right
          ? a.title.localeCompare(b.title)
          : (left < right ? -1 : 1) * (down ? -1 : 1);
      });
    const from = Number(wanted.get("after") ?? 0);
    return route.fulfill(
      json({
        entries: matching.slice(from, from + 50).map(({ picture, ...track }) => ({
          ...track,
          ...(bare || picture === undefined ? {} : { picture }),
          media: "sha256-x",
          bytes: 1,
        })),
        cursor: from + 50 < matching.length ? String(from + 50) : null,
        total: matching.length,
      }),
    );
  });
}

const screen = (page: Page) => page.getByRole("group", { name: "Music library" });
const note = (page: Page) => screen(page).getByRole("status");
const lines = (page: Page) => page.getByRole("grid", { name: "Tracks" }).locator("tr[data-id]");
const heading = (page: Page, name: string) =>
  page.getByRole("columnheader", { name }).getByRole("button");
async function connect(page: Page) {
  await page.goto("/?library");
  await page.getByRole("button", { name: "Music library" }).click();
  await page.getByLabel("Library address").fill("mleko.test");
  await page.getByLabel("Library password or key").fill(key);
  await page.getByLabel("Library password or key").press("Enter");
}

test("says how many tracks the library holds, on every page", async ({ page }) => {
  await serve(page, []);
  await connect(page);
  await expect(note(page)).toHaveText("mleko test · tracks 1–50 of 130");
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(note(page)).toHaveText("mleko test · tracks 51–100 of 130");
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(note(page)).toHaveText("mleko test · tracks 101–130 of 130");
  // A search that fits a page says how many it found.
  await page.getByLabel("Search the library").fill("track 00");
  await expect(note(page)).toHaveText("mleko test · 10 tracks");
});

test("orders the whole library by the heading pressed, and pages on in that order", async ({
  page,
}) => {
  const asked: Array<string> = [];
  await serve(page, asked);
  await connect(page);
  await expect(lines(page).first()).toContainText("Track 000");

  // The oldest track is the last by title, and no page by title but the last holds it.
  await heading(page, "Year").click();
  await expect(lines(page).first()).toContainText("Track 128");
  await expect(page.getByRole("columnheader", { name: "Year" })).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
  // The library ordered it, so nothing is said of the page.
  await expect(note(page)).toHaveText("mleko test · tracks 1–50 of 130");
  expect(asked.at(-1)).toBe("search=&sort=year&order=asc");

  await page.getByRole("button", { name: "Next page" }).click();
  await expect(note(page)).toHaveText("mleko test · tracks 51–100 of 130");
  expect(asked.at(-1)).toBe("search=&after=50&sort=year&order=asc");
  // A track that names no year is last, whichever way the list runs.
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(lines(page).last()).toContainText("Track 129");

  // The other way starts again from the first page.
  await heading(page, "Year").click();
  await expect(note(page)).toHaveText("mleko test · tracks 1–50 of 130");
  await expect(lines(page).first()).toContainText("Track 000");
  expect(asked.at(-1)).toBe("search=&sort=year&order=desc");
});

test("shows only one genre, year or kind of file, with what the library holds of each", async ({
  page,
}) => {
  const asked: Array<string> = [];
  await serve(page, asked);
  await connect(page);
  const filters = screen(page).getByRole("group", { name: "Filters" });
  const genre = filters.getByLabel("Genre filter");
  await expect(genre.getByRole("option")).toHaveText(["All", "Ambient (78)", "Techno (39)"]);
  await expect(filters.getByLabel("Format filter").getByRole("option")).toHaveText([
    "All",
    "FLAC (65)",
    "MP3 (65)",
  ]);

  await genre.selectOption("Techno");
  await expect(note(page)).toHaveText("mleko test · 39 tracks");
  await expect(lines(page)).toHaveCount(39);
  expect(asked.at(-1)).toBe("search=&genre=Techno");

  // A filter holds through a search and an order, and each narrows what the other left.
  await filters.getByLabel("Format filter").selectOption("flac");
  await expect(note(page)).toHaveText("mleko test · 22 tracks");
  await page.getByLabel("Search the library").fill("track 0");
  await expect(note(page)).toHaveText("mleko test · 17 tracks");
  await heading(page, "Title").click();
  await heading(page, "Title").click();
  await expect(lines(page).first()).toContainText("Track 096");
  expect(asked.at(-1)).toBe("search=track+0&sort=title&order=desc&genre=Techno&format=flac");

  await filters.getByLabel("Year filter").selectOption("2100");
  await expect(note(page)).toHaveText("mleko test · 1 track");
  // Nothing matches, and the library is not called empty for it.
  await filters.getByLabel("Year filter").selectOption("2099");
  await expect(screen(page).getByText("No matches")).toBeVisible();

  await filters.getByLabel("Year filter").selectOption("");
  await filters.getByLabel("Format filter").selectOption("");
  await genre.selectOption("");
  await page.getByLabel("Search the library").fill("");
  await expect(note(page)).toHaveText("mleko test · tracks 1–50 of 130");
});

test("shows each track's picture and how long it runs, and asks for a picture once", async ({
  page,
}) => {
  const asked: Array<string> = [];
  const pictured: Array<string> = [];
  await serve(page, asked, pictured);
  await connect(page);
  const grid = page.getByRole("grid", { name: "Tracks" });
  await expect(lines(page).first()).toContainText("1:00");
  // Forty-five of the page's fifty tracks have a picture, and the rest keep its place empty.
  await expect(grid.locator('[data-face="Art"] img[src^="blob:"]')).toHaveCount(45);
  // The five with none show their genre's face, as a sleeve does, and these name no genre.
  await expect(grid.locator('[data-face="Genre"]')).toHaveCount(5);
  await expect(grid.locator('[data-face="Genre"][data-family="Unknown"]')).toHaveCount(5);
  // Two pictures between them, each asked for once.
  expect(pictured.toSorted()).toEqual(covers);

  // The next page has the same two, and they are not asked for again.
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(note(page)).toHaveText("mleko test · tracks 51–100 of 130");
  await expect(grid.locator('[data-face="Art"] img[src^="blob:"]')).toHaveCount(45);
  expect(pictured).toHaveLength(2);

  // The library orders by length, as by any column.
  await heading(page, "Time").click();
  await expect(note(page)).toHaveText("mleko test · tracks 1–50 of 130");
  await expect(lines(page).first()).toContainText("Track 000");
  expect(asked.at(-1)).toBe("search=&sort=length&order=asc");
  await heading(page, "Time").click();
  await expect(lines(page).first()).toContainText("Track 128");
  expect(asked.at(-1)).toBe("search=&sort=length&order=desc");
  await expect(lines(page).first()).toContainText("3:08");

  // The picked track shows its picture and its length beside what else is known of it.
  await lines(page).first().click();
  const picked = screen(page).getByRole("group", { name: "Picked track" });
  await expect(picked.locator('img[src^="blob:"]')).toBeVisible();
  await expect(picked.getByText("3:08")).toBeVisible();
  await expect(picked.getByRole("button", { name: "Load the picked track" })).toBeInViewport();
  expect(pictured).toHaveLength(2);
});

test("draws a track with no picture the face of its genre", async ({ page }) => {
  // A library none of whose tracks has a picture: every line still has its artwork.
  await serve(page, [], [], { bare: true });
  await connect(page);
  const grid = page.getByRole("grid", { name: "Tracks" });
  await expect(grid.locator('[data-layout="Cover"]')).toHaveCount(50);
  await expect(grid.locator('[data-face="Art"]')).toHaveCount(0);
  await expect(grid.locator('[data-family="Techno"]')).toHaveCount(15);
  await expect(grid.locator('[data-family="Ambient"]')).toHaveCount(30);
  await expect(grid.locator('[data-family="Unknown"]')).toHaveCount(5);
  // The face is drawn, not left dark: it has the ground a sleeve of that genre has.
  const ground = lines(page).first().locator('[data-part="ground"]');
  await expect(ground).toBeVisible();
  expect((await ground.boundingBox())?.width).toBeCloseTo(28, 0);
});
