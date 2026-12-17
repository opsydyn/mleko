// Asks the deployed server, as a listener, for what the Player's albums and artists screens
// ask for, and says what came back. Run it by `bun run listen`, which reads the address and
// the key through varlock (docs/adr/0030-secrets-through-varlock.md); neither is ever typed.
import { env, exit } from "node:process";

const { MLEKO_SERVER: server, MLEKO_LISTENER_KEY: key } = env;
if (!server || !key) {
  console.error("No server or listener key: run this as `bun run listen`.");
  exit(1);
}

/** One of the server's lists, as the Player asks for it. */
const ask = async (path, params) => {
  const url = new URL(path, server);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  const response = await fetch(url, { headers: { authorization: `Bearer ${key}` } });
  if (!response.ok) throw new Error(`${url.pathname}${url.search} answered ${response.status}`);
  return response.json();
};

const albums = await ask("/albums", { search: "", sort: "name", order: "asc" });
console.log(`${albums.total} albums`);
for (const album of albums.entries)
  console.log(
    `  ${album.name} · ${album.artist ?? "Various artists"} · ${album.year ?? "no year"} · ${album.tracks} tracks`,
  );

const artists = await ask("/artists", { search: "" });
console.log(`${artists.total} artists`);
for (const artist of artists.entries)
  console.log(`  ${artist.name} · ${artist.albums} albums · ${artist.tracks} tracks`);

// Each album opened, as the Player opens one: all its tracks, in its own order.
for (const album of albums.entries) {
  const tracks = await ask("/tracks", {
    search: "",
    album: album.name,
    albumArtist: album.albumArtist ?? "",
    sort: "album",
    order: "asc",
    take: "200",
  });
  const titles = tracks.entries.map((track) => track.title);
  const whole = titles.length === album.tracks ? "all of it" : `${album.tracks} expected`;
  console.log(`${album.name}: ${titles.length} tracks, ${whole}: ${titles.join(" · ")}`);
}
