import { test, expect, type Page } from "@playwright/test";

// One of Mleko's own servers, made here for the test, that lists the albums and artists its
// tracks make as infra/server does (docs/adr/0029-albums-and-artists.md). The Player shows
// what comes back and asks an album's tracks for by its name and who its tracks say it is by.
const server = "http://mleko.test";
const key = "mleko_fixture";
const cover = `sha256-${"c".repeat(64)}`;

type Held = {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumArtist?: string;
  track: number;
  year: string;
  seconds: number;
  picture?: string;
};
const held: ReadonlyArray<Held> = [
  // Listed by title, the album's tracks stand in another order than their own.
  ...["Zenith", "Alpha", "Middle"].map((title, at) => ({
    id: `h${at}`,
    title,
    artist: "Valentino Kanzyani",
    album: "House Soul Remixes",
    albumArtist: "Valentino Kanzyani",
    track: at + 1,
    year: "2001",
    seconds: 400,
  })),
  ...["Phat Bass", "Dirty Bass"].map((title, at) => ({
    id: `i${at}`,
    title,
    artist: "Carl Cox",
    album: "Intec 50 EP",
    albumArtist: "Carl Cox",
    track: at + 1,
    year: "2006",
    seconds: 300,
    picture: cover,
  })),
  // An album by many, which no track says is by anyone.
  ...[
    ["Café One", "Big Endians"],
    ["Café Two", "Kenny Hawkes"],
  ].map(([title, artist], at) => ({
    id: `c${at}`,
    title: title!,
    artist: artist!,
    album: "Café Sessions",
    track: at + 1,
    year: "1999",
    seconds: 200,
  })),
];
const grouped = new Map<string, Array<Held>>();
for (const track of held) {
  const named = `${track.album}\u0001${track.albumArtist ?? ""}`;
  grouped.set(named, [...(grouped.get(named) ?? []), track]);
}
const albums = [...grouped.values()].map((tracks) => {
  const [first] = tracks;
  return {
    name: first!.album,
    ...(first!.albumArtist === undefined
      ? {}
      : { artist: first!.albumArtist, albumArtist: first!.albumArtist }),
    year: first!.year,
    tracks: tracks.length,
    seconds: tracks.reduce((sum, track) => sum + track.seconds, 0),
    ...(first!.picture === undefined ? {} : { picture: first!.picture }),
  };
});
const artists = [...new Set(held.map((track) => track.artist))].toSorted().map((name) => ({
  name,
  albums: new Set(held.filter((track) => track.artist === name).map((track) => track.album)).size,
  tracks: held.filter((track) => track.artist === name).length,
}));
const dot = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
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
const page = <A>(entries: ReadonlyArray<A>) => ({ entries, cursor: null, total: entries.length });

/** Serves the library, and notes the path and query of each list asked for. */
async function serve(
  on: Page,
  asked: Array<string>,
  // `unshelved` is a server from before albums and artists were listed.
  { unshelved = false }: { unshelved?: boolean } = {},
) {
  await on.route(`${server}/**`, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.headers()["authorization"] !== `Bearer ${key}`)
      return route.fulfill(json({ mleko: { asks: "key" } }, 401));
    if (url.pathname === "/")
      return route.fulfill(json({ mleko: { id: "test", name: "mleko test" } }));
    if (url.pathname === "/facets")
      return route.fulfill(json({ genres: [], years: [], formats: [] }));
    if (url.pathname.startsWith("/pictures/"))
      return route.fulfill({ status: 200, contentType: "image/png", headers: cors, body: dot });
    const wanted = url.searchParams;
    const text = (wanted.get("search") ?? "").toLowerCase();
    if (url.pathname === "/albums" && !unshelved) {
      asked.push(`/albums?${wanted}`);
      const by = wanted.get("sort") ?? "name";
      return route.fulfill(
        json(
          page(
            albums
              .filter((album) => album.name.toLowerCase().includes(text))
              .filter((album) => !wanted.has("artist") || album.artist === wanted.get("artist"))
              .toSorted((a, b) =>
                by === "year"
                  ? Number(a.year) - Number(b.year)
                  : by === "artist"
                    ? (a.artist ?? "~").localeCompare(b.artist ?? "~")
                    : a.name.localeCompare(b.name),
              ),
          ),
        ),
      );
    }
    if (url.pathname === "/artists" && !unshelved) {
      asked.push(`/artists?${wanted}`);
      return route.fulfill(
        json(page(artists.filter((artist) => artist.name.toLowerCase().includes(text)))),
      );
    }
    if (url.pathname !== "/tracks")
      return route.fulfill({ status: 404, headers: cors, body: "Not found" });
    asked.push(`/tracks?${wanted}`);
    const matching = held
      .filter((track) => track.title.toLowerCase().includes(text))
      .filter((track) => !wanted.has("album") || track.album === wanted.get("album"))
      .filter(
        (track) =>
          !wanted.has("albumArtist") || (track.albumArtist ?? "") === wanted.get("albumArtist"),
      )
      .toSorted((a, b) =>
        wanted.get("sort") === "album" ? a.track - b.track : a.title.localeCompare(b.title),
      );
    return route.fulfill(
      json(
        page(
          matching.map(({ id, title, artist, album, year, seconds, picture }) => ({
            id,
            title,
            artist,
            album,
            year,
            seconds,
            ...(picture === undefined ? {} : { picture }),
            contentType: "audio/flac",
            media: "sha256-x",
            bytes: 1,
          })),
        ),
      ),
    );
  });
}

const screen = (on: Page) => on.getByRole("group", { name: "Music library" });
const note = (on: Page) => screen(on).getByRole("status");
const lines = (on: Page) => on.getByRole("grid", { name: "Tracks" }).locator("tr[data-id]");
const sleeves = (on: Page) => on.getByRole("listbox", { name: "Albums" }).getByRole("option");
const crumb = (on: Page) => on.getByRole("navigation", { name: "Where in the library" });
const viewKey = (on: Page, name: string) =>
  on.getByRole("button", { name: `List the library's ${name}` });
/** Expects the albums shown to be these, in this order. */
async function expectAlbums(on: Page, names: ReadonlyArray<string>) {
  await expect(sleeves(on)).toHaveCount(names.length);
  for (const [at, name] of names.entries())
    await expect(sleeves(on).nth(at)).toHaveAccessibleName(name);
}
async function connect(on: Page) {
  await on.goto("/?library");
  await on.getByRole("button", { name: "Music library" }).click();
  await on.getByLabel("Library address").fill("mleko.test");
  await on.getByLabel("Library password or key").fill(key);
  await on.getByLabel("Library password or key").press("Enter");
}

test("lists the albums the tracks make, and opens one in its own order", async ({ page: on }) => {
  const asked: Array<string> = [];
  await serve(on, asked);
  await connect(on);
  await expect(note(on)).toHaveText("mleko test · 7 tracks");

  await viewKey(on, "albums").click();
  await expect(note(on)).toHaveText("mleko test · 3 albums");
  expect(asked.at(-1)).toBe("/albums?search=&sort=name&order=asc");
  await expect(viewKey(on, "albums")).toHaveAttribute("aria-pressed", "true");
  // An album no track says is by anyone is by various artists.
  await expectAlbums(on, [
    "Café Sessions, Various artists",
    "House Soul Remixes, Valentino Kanzyani",
    "Intec 50 EP, Carl Cox",
  ]);

  await sleeves(on).nth(1).click();
  const picked = on.getByRole("group", { name: "Picked album" });
  await expect(picked).toContainText("2001 · 3 tracks · 20:00");
  await picked.getByRole("button", { name: "Open the picked album" }).click();
  // Its tracks come in their own order, not by title, and the screen says whose they are.
  await expect(lines(on)).toHaveText([/Zenith/, /Alpha/, /Middle/]);
  expect(asked.at(-1)).toBe(
    "/tracks?search=&album=House+Soul+Remixes&albumArtist=Valentino+Kanzyani&sort=album&order=asc&take=200",
  );
  await expect(crumb(on)).toContainText("Albums › House Soul Remixes");
  // The album is listed whole, so there is nothing in it to search.
  await expect(on.getByLabel("Search the library")).toBeDisabled();

  // Back is to the albums as they were left, the one opened still picked.
  await crumb(on).getByRole("button", { name: "Back to where the library was" }).click();
  await expect(sleeves(on).nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(crumb(on)).toHaveCount(0);

  // An album pressed twice opens too, and one by nobody is asked for by nobody.
  await sleeves(on).first().dblclick();
  await expect(lines(on)).toHaveText([/Café One/, /Café Two/]);
  expect(asked.at(-1)).toBe(
    "/tracks?search=&album=Caf%C3%A9+Sessions&albumArtist=&sort=album&order=asc&take=200",
  );
});

test("lists albums in the order picked, and an artist's albums", async ({ page: on }) => {
  const asked: Array<string> = [];
  await serve(on, asked);
  await connect(on);
  await viewKey(on, "albums").click();
  await on.getByLabel("Album order").selectOption("year");
  await expect(sleeves(on).first()).toHaveAccessibleName("Café Sessions, Various artists");
  await expect(sleeves(on).last()).toHaveAccessibleName("Intec 50 EP, Carl Cox");
  expect(asked.at(-1)).toBe("/albums?search=&sort=year&order=asc");

  await viewKey(on, "artists").click();
  const named = on.getByRole("grid", { name: "Artists" }).locator("tr[data-id]");
  await expect(named).toHaveCount(4);
  await expect(note(on)).toHaveText("mleko test · 4 artists");
  // Enter on an artist lists their albums.
  await named.filter({ hasText: "Carl Cox" }).press("Enter");
  await expectAlbums(on, ["Intec 50 EP, Carl Cox"]);
  expect(asked.at(-1)).toBe("/albums?search=&sort=year&order=asc&artist=Carl+Cox");
  await expect(crumb(on)).toContainText("Artists › Carl Cox");

  await crumb(on).getByRole("button", { name: "Back to where the library was" }).click();
  await expect(named).toHaveCount(4);
  await expect(viewKey(on, "artists")).toHaveAttribute("aria-pressed", "true");
});

test("a search searches what the screen lists", async ({ page: on }) => {
  const asked: Array<string> = [];
  await serve(on, asked);
  await connect(on);
  await viewKey(on, "albums").click();
  await on.getByLabel("Search the library").fill("intec");
  await expectAlbums(on, ["Intec 50 EP, Carl Cox"]);
  expect(asked.at(-1)).toBe("/albums?search=intec&sort=name&order=asc");
  await viewKey(on, "tracks").click();
  await expect(lines(on)).toHaveCount(0);
  expect(asked.at(-1)).toBe("/tracks?search=intec");
});

test("a library that lists no albums has no keys for them", async ({ page: on }) => {
  await serve(on, [], { unshelved: true });
  await connect(on);
  await expect(note(on)).toHaveText("mleko test · 7 tracks");
  await expect(viewKey(on, "albums")).toHaveCount(0);
  await expect(viewKey(on, "artists")).toHaveCount(0);
});
