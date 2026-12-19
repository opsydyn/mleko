// Every route of the server, asked for over HTTP as nobody, a stranger, a listener and the
// owner (docs/adr/0024-routes-in-the-gate.md). The Worker's handlers are not reached by
// the model's stories or the door's tests, so this starts the server as `bun run dev`
// does, in workerd on this machine, and asks it. Nothing is deployed and no account is
// needed.
//
// It runs on a stage of its own, `routes_check`, with an owner key made for the run and
// kept in a file outside the repository, so it neither reads nor disturbs the library
// `bun run dev` keeps. Every track it imports carries the run's own mark and is removed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const run = randomBytes(4).toString("hex");
const owner = randomBytes(32).toString("hex");
const stranger = "mleko_" + "0".repeat(64);
const secrets = mkdtempSync(join(tmpdir(), "mleko-routes-"));
const seed = "rc-" + run + "-seed";
const seedBytes = new TextEncoder().encode(("seed " + run + " ").repeat(40));

let server;
let base;

/** Starts the server and answers with its address once it says it is ready. */
const started = () =>
  new Promise((resolve, reject) => {
    writeFileSync(join(secrets, "env"), "MLEKO_OWNER_KEY=" + owner + "\n", { mode: 0o600 });
    // Its own process group, so that workerd is stopped with it.
    server = spawn(
      "bunx",
      [
        "alchemy",
        "dev",
        "--stage",
        "routes_check",
        "--env-file",
        join(secrets, "env"),
        "--no-input",
      ],
      { cwd: here, detached: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    let said = "";
    const hear = (chunk) => {
      said += chunk;
      const ready = /ready at (http:\/\/[\w.:-]+)/.exec(said);
      if (ready) resolve(ready[1]);
    };
    server.stdout.setEncoding("utf8").on("data", hear);
    server.stderr.setEncoding("utf8").on("data", hear);
    server.on("error", reject);
    server.on("exit", (code) =>
      reject(new Error("The server stopped before it was ready (" + code + "):\n" + said)),
    );
  });

const ask = async (method, path, { key, body, headers = {}, scheme = "Bearer" } = {}) => {
  const response = await fetch(base + path, {
    method,
    body,
    headers: {
      ...headers,
      ...(key === undefined ? {} : { authorization: scheme + " " + key }),
      ...(body === undefined ? {} : { "content-type": "audio/mpeg" }),
    },
  });
  const bytes = new Uint8Array(await response.arrayBuffer());
  return {
    status: response.status,
    bytes,
    headers: response.headers,
    json: () => JSON.parse(new TextDecoder().decode(bytes)),
  };
};
const status = async (...asked) => (await ask(...asked)).status;
const text = (words) => new TextEncoder().encode(words);
/** The ids of this run's tracks that the list holds. */
const listed = async (key = owner) =>
  (await ask("GET", "/tracks?search=" + run + "&take=200", { key }))
    .json()
    .entries.map((entry) => entry.id)
    .sort();

before(
  async () => {
    base = await started();
    assert.equal(
      await status("PUT", "/tracks/" + seed + "?title=Seed%20" + run, {
        key: owner,
        body: seedBytes,
      }),
      201,
    );
  },
  { timeout: 120_000 },
);

after(async () => {
  if (base !== undefined) await ask("DELETE", "/tracks/" + seed, { key: owner });
  if (server?.pid !== undefined) process.kill(-server.pid, "SIGTERM");
  rmSync(secrets, { recursive: true, force: true });
});

/** Every route, with the body a PUT needs. The last is no route at all. */
const routes = [
  ["GET", "/"],
  ["GET", "/tracks"],
  ["GET", "/facets"],
  ["GET", "/albums"],
  ["GET", "/artists"],
  ["GET", "/tracks/" + seed],
  ["GET", "/tracks/" + seed + "/audio"],
  ["HEAD", "/tracks/" + seed + "/audio"],
  ["GET", "/pictures/sha256-" + "0".repeat(64)],
  ["PUT", "/tracks/rc-" + run + "-refused"],
  ["POST", "/tracks/" + seed + "/tags"],
  ["PUT", "/tracks/" + seed + "/picture"],
  ["DELETE", "/tracks/" + seed + "/picture"],
  ["DELETE", "/tracks/" + seed],
  ["POST", "/keys?listener=eve"],
  ["GET", "/keys"],
  ["DELETE", "/keys/abc"],
  ["GET", "/nowhere"],
];
const sent = (method) => (method === "PUT" ? { body: text("x") } : {});

test("tells nobody and a stranger only that a key is asked for", async () => {
  for (const [method, path] of routes) {
    assert.equal(await status(method, path, sent(method)), 401, "nobody " + method + " " + path);
    assert.equal(
      await status(method, path, { ...sent(method), key: stranger }),
      401,
      "a stranger " + method + " " + path,
    );
  }
  assert.equal(await status("GET", "/tracks", { key: owner, scheme: "Basic" }), 401);
  assert.equal(await status("GET", "/", { key: owner.slice(0, -1) }), 401);
  assert.deepEqual((await ask("GET", "/")).json(), { mleko: { asks: "key" } });
  // Nothing was stored or removed for them.
  assert.equal(await status("GET", "/tracks/rc-" + run + "-refused", { key: owner }), 404);
  assert.equal(await status("GET", "/tracks/" + seed, { key: owner }), 200);
});

test("lets a browser on another origin ask leave to send a key", async () => {
  const leave = await ask("OPTIONS", "/tracks", {
    headers: {
      origin: "http://localhost:5173",
      "access-control-request-method": "GET",
      "access-control-request-headers": "authorization",
    },
  });
  assert.equal(leave.status, 204);
  assert.match(leave.headers.get("access-control-allow-headers"), /authorization/);
  assert.match(leave.headers.get("access-control-allow-methods"), /DELETE/);
});

test("says which server it is, with the id its database was made with, every time", async () => {
  const { mleko } = (await ask("GET", "/", { key: owner })).json();
  assert.match(mleko.id, /^srv-[0-9a-f]{32}$/);
  assert.equal(mleko.name, "mleko");
  assert.equal((await ask("GET", "/", { key: owner })).json().mleko.id, mleko.id);
});

test("makes a listener a key that reads the library and changes nothing, until revoked", async () => {
  assert.equal((await ask("GET", "/", { key: owner })).json().actor, "Owner");
  assert.equal(await status("POST", "/keys?listener=a%20b", { key: owner }), 400);
  const before = (await ask("GET", "/keys", { key: owner })).json().keys.length;
  const made = await ask("POST", "/keys?listener=ada-" + run, { key: owner });
  assert.equal(made.status, 201);
  assert.equal(made.headers.get("cache-control"), "no-store");
  const { key, id } = made.json();
  assert.match(key, /^mleko_[0-9a-f]{64}$/);
  assert.ok(!id.includes(key.slice(6)), "a key's id gives the key away");
  const keys = (await ask("GET", "/keys", { key: owner })).json().keys;
  assert.deepEqual(
    keys.filter((each) => each.id === id).map((each) => [each.listener, "revoked" in each]),
    [["ada-" + run, false]],
  );
  assert.ok(!JSON.stringify(keys).includes(key.slice(6)), "the list of keys holds a key");
  assert.ok(!JSON.stringify(keys).includes(owner), "the list of keys holds the owner's key");

  assert.equal((await ask("GET", "/", { key })).json().actor, "Listener");
  assert.deepEqual(await listed(key), [seed]);
  assert.equal(await status("GET", "/tracks/" + seed, { key }), 200);
  assert.deepEqual((await ask("GET", "/tracks/" + seed + "/audio", { key })).bytes, seedBytes);
  const part = await ask("GET", "/tracks/" + seed + "/audio", {
    key,
    headers: { range: "bytes=10-109" },
  });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 10-109/" + seedBytes.length);
  assert.deepEqual(part.bytes, seedBytes.slice(10, 110));
  assert.equal(await status("HEAD", "/tracks/" + seed + "/audio", { key }), 200);
  assert.equal(
    await status("GET", "/tracks/" + seed + "/audio", { key, headers: { range: "bytes=999999-" } }),
    416,
  );
  // Asked by its file's hash, the audio may be kept for good; asked by the track's id
  // alone, which can take another file, it may not.
  const seedFile = (await ask("GET", "/tracks/" + seed, { key })).json().media;
  const named = "/tracks/" + seed + "/audio?media=" + seedFile;
  const kept = await ask("GET", named, { key });
  assert.deepEqual(kept.bytes, seedBytes);
  assert.equal(kept.headers.get("cache-control"), "private, max-age=31536000, immutable");
  assert.equal(
    (await ask("GET", "/tracks/" + seed + "/audio", { key })).headers.get("cache-control"),
    null,
  );
  const keptPart = await ask("GET", named, { key, headers: { range: "bytes=10-109" } });
  assert.equal(keptPart.status, 206);
  assert.deepEqual(keptPart.bytes, seedBytes.slice(10, 110));
  assert.equal(keptPart.headers.get("cache-control"), "private, max-age=31536000, immutable");
  assert.equal(await status("HEAD", named, { key }), 200);
  // A file the track has not is not to be had by it.
  const elsewhere = "/tracks/" + seed + "/audio?media=sha256-" + "0".repeat(64);
  assert.equal(await status("GET", elsewhere, { key }), 404);
  assert.equal(await status("GET", named, {}), 401);
  assert.equal(await status("GET", "/nowhere", { key }), 404);
  assert.equal(await status("GET", "/albums", { key }), 200);
  assert.equal(await status("GET", "/artists", { key }), 200);

  const theOwners = routes.filter(
    ([method, path]) => ["PUT", "POST", "DELETE"].includes(method) || path === "/keys",
  );
  assert.equal(theOwners.length, 8);
  for (const [method, path] of theOwners)
    assert.equal(
      await status(method, path, { ...sent(method), key }),
      403,
      "a listener " + method + " " + path,
    );
  assert.equal(await status("DELETE", "/keys/" + id, { key }), 403);
  assert.equal(await status("GET", "/tracks/rc-" + run + "-refused", { key: owner }), 404);
  assert.deepEqual((await ask("GET", "/tracks/" + seed + "/audio", { key })).bytes, seedBytes);
  assert.equal((await ask("GET", "/keys", { key: owner })).json().keys.length, before + 1);

  assert.equal(await status("DELETE", "/keys/" + id, { key: owner }), 204);
  // At once: the next request with the key is refused.
  assert.equal(await status("GET", "/tracks", { key }), 401);
  assert.equal(await status("GET", "/tracks/" + seed + "/audio", { key }), 401);
  assert.equal(await status("DELETE", "/keys/" + id, { key: owner }), 204);
  assert.equal(await status("DELETE", "/keys/" + "f".repeat(64), { key: owner }), 404);
  const revoked = (await ask("GET", "/keys", { key: owner })).json().keys;
  assert.ok("revoked" in revoked.find((each) => each.id === id));
});

test("lists in the order asked for, filters, counts, and refuses what it does not know", async () => {
  const mine = "search=" + run;
  const get = (query, key = owner) => ask("GET", "/tracks?" + query, { key });
  // Two more tracks beside the seed. None has tags, so all are level in every column
  // but the title, and the kind of file is what the upload said it was.
  const [a, b] = ["a", "b"].map((each) => "rc-" + run + "-ord-" + each);
  const put = (id, title) =>
    status("PUT", "/tracks/" + id + "?title=" + title + "%20" + run, {
      key: owner,
      body: text(("ordered " + id + " ").repeat(8)),
    });
  assert.equal(await put(a, "Zulu"), 201);
  assert.equal(await put(b, "Alpha"), 201);
  const ids = (answered) => answered.json().entries.map((entry) => entry.id);

  const plain = await get(mine);
  assert.deepEqual(ids(plain), [b, seed, a]);
  assert.equal(plain.json().total, 3);
  assert.deepEqual(ids(await get(mine + "&sort=title&order=desc")), [a, seed, b]);
  // Level in the column, they stand by title whichever way it runs.
  for (const sort of ["artist", "album", "genre", "year", "format", "length"])
    for (const order of ["asc", "desc"])
      assert.deepEqual(
        ids(await get(mine + "&sort=" + sort + "&order=" + order)),
        [b, seed, a],
        sort + " " + order,
      );

  // A page at a time under an order, with the count of them all on each.
  const first = await get(mine + "&sort=title&order=desc&take=2");
  assert.deepEqual(ids(first), [a, seed]);
  assert.equal(first.json().total, 3);
  const cursor = encodeURIComponent(first.json().cursor);
  const second = await get(mine + "&sort=title&order=desc&take=2&after=" + cursor);
  assert.deepEqual(ids(second), [b]);
  assert.equal(second.json().total, 3);
  assert.equal(second.json().cursor, null);
  // The same cursor under another order starts from the beginning.
  assert.deepEqual(ids(await get(mine + "&take=1&after=" + cursor)), [b]);

  assert.deepEqual(ids(await get(mine + "&format=mp3")), [b, seed, a]);
  const none = await get(mine + "&format=flac");
  assert.deepEqual([ids(none), none.json().total], [[], 0]);
  assert.equal((await get(mine + "&genre=techno")).json().total, 0);
  assert.equal((await get(mine + "&year=2001")).json().total, 0);

  for (const wrong of ["sort=bytes", "sort=", "order=up", "year=01", "year=20011", "year=abcd"]) {
    const refused = await get(mine + "&" + wrong);
    assert.equal(refused.status, 400, wrong);
    assert.equal(typeof refused.json().refused, "string", wrong);
  }

  const facets = (await ask("GET", "/facets", { key: owner })).json();
  assert.deepEqual(Object.keys(facets).sort(), ["formats", "genres", "years"]);
  assert.ok(facets.formats.find((each) => each.value === "mp3").tracks >= 3);
  assert.equal(await status("POST", "/facets", { key: owner }), 404);

  assert.equal(await status("DELETE", "/tracks/" + a, { key: owner }), 204);
  assert.equal(await status("DELETE", "/tracks/" + b, { key: owner }), 204);
  assert.equal((await get(mine)).json().total, 1);
});

test("answers an import only once the track can be read", async () => {
  for (let round = 0; round < 12; round += 1) {
    const id = "rc-" + run + "-now-" + round;
    const bytes = text(("readable " + id + " ").repeat(8));
    const title = "?title=Now%20" + run + "%20" + round;
    assert.equal(await status("PUT", "/tracks/" + id + title, { key: owner, body: bytes }), 201);
    // The very next requests, with no pause.
    assert.equal(await status("GET", "/tracks/" + id, { key: owner }), 200, "read, round " + round);
    assert.deepEqual((await ask("GET", "/tracks/" + id + "/audio", { key: owner })).bytes, bytes);
    assert.ok((await listed()).includes(id), "listed, round " + round);
    assert.equal(
      await status("PUT", "/tracks/" + id + title, { key: owner, body: text("other") }),
      409,
    );
    assert.equal(await status("POST", "/tracks/" + id + "/tags", { key: owner }), 200);
    assert.equal(await status("DELETE", "/tracks/" + id, { key: owner }), 204);
    assert.equal(await status("GET", "/tracks/" + id, { key: owner }), 404, "gone, round " + round);
  }
  assert.deepEqual(await listed(), [seed]);
});

test("removes a track, and its file only with the last track that has it", async () => {
  const [a, b, c] = ["a", "b", "c"].map((each) => "rc-" + run + "-rm-" + each);
  const one = text(("first file " + run + " ").repeat(8));
  const two = text(("second file " + run + " ").repeat(8));
  const put = (id, body) =>
    status("PUT", "/tracks/" + id + "?title=Rm%20" + run, { key: owner, body });
  const audio = async (id) => (await ask("GET", "/tracks/" + id + "/audio", { key: owner })).bytes;
  assert.equal(await put(a, one), 201);
  assert.equal(await put(b, one), 201);
  assert.equal(await put(c, two), 201);
  const fileOf = async (id) => (await ask("GET", "/tracks/" + id, { key: owner })).json().media;
  const had = await fileOf(a);

  assert.equal(await status("DELETE", "/tracks/" + a, { key: owner }), 204);
  assert.equal(await status("GET", "/tracks/" + a, { key: owner }), 404);
  assert.equal(await status("GET", "/tracks/" + a + "/audio", { key: owner }), 404);
  assert.deepEqual(await listed(), [b, c, seed].sort());
  // The same file under another id is still there.
  assert.deepEqual(await audio(b), one);
  assert.equal(await status("DELETE", "/tracks/" + a, { key: owner }), 404);
  assert.equal(await status("DELETE", "/tracks/rc-" + run + "-never", { key: owner }), 404);

  assert.equal(await status("DELETE", "/tracks/" + b, { key: owner }), 204);
  assert.equal(await status("GET", "/tracks/" + b + "/audio", { key: owner }), 404);
  assert.deepEqual(await audio(c), two);

  // A removed id takes another file, and can be removed again at once.
  assert.equal(await put(a, two), 201);
  assert.deepEqual(await audio(a), two);
  // An address that named its first file by the id finds nothing now, so what a browser
  // kept from it is never taken for the id's new file.
  const has = await fileOf(a);
  assert.notEqual(has, had);
  const byFile = (file) => "/tracks/" + a + "/audio?media=" + file;
  assert.equal(await status("GET", byFile(had), { key: owner }), 404);
  assert.deepEqual((await ask("GET", byFile(has), { key: owner })).bytes, two);
  assert.equal(await status("DELETE", "/tracks/" + a, { key: owner }), 204);
  assert.deepEqual(await audio(c), two);
  assert.equal(await status("DELETE", "/tracks/" + c, { key: owner }), 204);
  assert.deepEqual(await listed(), [seed]);
  assert.deepEqual(await audio(seed), seedBytes);
});

// --- An MP3 with a tag, a picture and sound, written as the formats describe them ------

const cat = (...parts) => Uint8Array.from(parts.flatMap((part) => Array.from(part)));
const ascii = (words) => Array.from(words, (letter) => letter.charCodeAt(0));
const big = (value) => [24, 16, 8, 0].map((shift) => (value >>> shift) & 0xff);
const tagFrame = (id, data) => cat(ascii(id), big(data.length), [0, 0], data);
/** Bytes that open as a PNG, and differ by what they are marked with. */
const png = (mark) =>
  cat([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], ascii(mark + " " + run));
/** A frame of silence: MPEG 1 layer III, 128 kbit/s at 44.1 kHz. */
const silence = () => {
  const frame = new Uint8Array(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  return frame;
};
const perFrame = 1152 / 44100;
const tune = (title, cover, frames) => {
  const tags = cat(
    tagFrame("TIT2", cat([0], ascii(title))),
    tagFrame("APIC", cat([0], ascii("image/png"), [0, 3, 0], cover)),
  );
  const size = [21, 14, 7, 0].map((shift) => (tags.length >> shift) & 0x7f);
  return cat(ascii("ID3"), [3, 0, 0], size, tags, ...Array.from({ length: frames }, silence));
};

test("reads albums and artists off the tracks, and gives an album's tracks in their order", async () => {
  const words = (said) => cat([0], ascii(said));
  const put = async (id, frames) => {
    const tags = cat(...frames.map(([frame, said]) => tagFrame(frame, words(said))));
    const size = [21, 14, 7, 0].map((shift) => (tags.length >> shift) & 0x7f);
    const body = cat(ascii("ID3"), [3, 0, 0], size, tags, ascii(id), silence(), silence());
    assert.equal(await status("PUT", "/tracks/" + id, { key: owner, body }), 201, id);
  };
  const mark = (said) => said + " " + run;
  const [mix1, mix2, one, two] = ["mix-1", "mix-2", "one", "two"].map(
    (each) => "rc-" + run + "-" + each,
  );
  // A compilation that names no album artist, its tracks out of order, and two albums of
  // one name told apart by the album artist their tags name.
  await put(mix2, [
    ["TIT2", mark("Second")],
    ["TALB", mark("Mix")],
    ["TPE1", mark("Ada")],
    ["TRCK", "2"],
  ]);
  await put(mix1, [
    ["TIT2", mark("First")],
    ["TALB", mark("Mix")],
    ["TPE1", mark("Bo")],
    ["TRCK", "1/2"],
  ]);
  await put(one, [
    ["TIT2", mark("Hit")],
    ["TALB", mark("Twin")],
    ["TPE1", mark("One")],
    ["TPE2", mark("One")],
  ]);
  await put(two, [
    ["TIT2", mark("Hit")],
    ["TALB", mark("Twin")],
    ["TPE1", mark("Two")],
    ["TPE2", mark("Two")],
  ]);

  const get = async (path) => {
    const answered = await ask("GET", path, { key: owner });
    assert.equal(answered.status, 200, path);
    return answered.json();
  };
  const albums = await get("/albums?search=" + run);
  assert.deepEqual(
    albums.entries.map((album) => [album.name, album.artist, album.albumArtist, album.tracks]),
    [
      [mark("Mix"), undefined, undefined, 2],
      [mark("Twin"), mark("One"), mark("One"), 1],
      [mark("Twin"), mark("Two"), mark("Two"), 1],
    ],
  );
  assert.equal(albums.total, 3);
  // By various artists, it is last by artist whichever way the order runs.
  const byArtist = await get("/albums?search=" + run + "&sort=artist&order=desc");
  assert.deepEqual(
    byArtist.entries.map((album) => album.artist),
    [mark("Two"), mark("One"), undefined],
  );
  const ofBo = await get("/albums?search=" + run + "&artist=" + encodeURIComponent(mark("bo")));
  assert.deepEqual([ofBo.entries.map((album) => album.name), ofBo.total], [[mark("Mix")], 1]);

  const first = await get("/albums?search=" + run + "&take=2");
  assert.equal(first.entries.length, 2);
  const rest = await get(
    "/albums?search=" + run + "&take=2&after=" + encodeURIComponent(first.cursor),
  );
  assert.deepEqual([rest.entries.map((album) => album.artist), rest.cursor], [[mark("Two")], null]);

  for (const wrong of ["sort=title", "order=up", "year=01", "format=mp3", "album=x"]) {
    const refused = await ask("GET", "/albums?" + wrong, { key: owner });
    assert.equal(refused.status, 400, wrong);
  }

  // An album's tracks, asked for as it is told apart: its name and its album artist, or none.
  const tracksOf = async (album, albumArtist) =>
    (
      await get(
        "/tracks?sort=album&album=" +
          encodeURIComponent(album) +
          "&albumArtist=" +
          encodeURIComponent(albumArtist),
      )
    ).entries.map((entry) => entry.id);
  assert.deepEqual(await tracksOf(mark("Mix"), ""), [mix1, mix2]);
  assert.deepEqual(await tracksOf(mark("twin"), mark("TWO")), [two]);
  assert.deepEqual((await get("/tracks?artist=" + encodeURIComponent(mark("one")))).total, 1);

  const artists = await get("/artists?search=" + run);
  assert.deepEqual(artists.entries, [
    { name: mark("Ada"), albums: 1, tracks: 1 },
    { name: mark("Bo"), albums: 1, tracks: 1 },
    { name: mark("One"), albums: 1, tracks: 1 },
    { name: mark("Two"), albums: 1, tracks: 1 },
  ]);
  assert.equal(artists.total, 4);
  assert.equal(await status("GET", "/albums/" + run, { key: owner }), 404);

  for (const id of [mix1, mix2, one, two])
    assert.equal(await status("DELETE", "/tracks/" + id, { key: owner }), 204);
  assert.equal((await get("/albums?search=" + run)).total, 0);
  assert.equal((await get("/artists?search=" + run)).total, 0);
});

test("keeps who a track's album is by and where it comes on it, and reads them again", async () => {
  const id = "rc-" + run + "-placed";
  const text = (words) => cat([0], ascii(words));
  const tags = cat(
    tagFrame("TIT2", text("Placed " + run)),
    tagFrame("TPE1", text("Kestrel")),
    tagFrame("TPE2", text("Various Artists")),
    tagFrame("TRCK", text("03/12")),
    tagFrame("TPOS", text("2/2")),
  );
  const size = [21, 14, 7, 0].map((shift) => (tags.length >> shift) & 0x7f);
  const body = cat(ascii("ID3"), [3, 0, 0], size, tags, silence(), silence());
  assert.equal(await status("PUT", "/tracks/" + id, { key: owner, body }), 201);
  const placed = { albumArtist: "Various Artists", trackNumber: 3, discNumber: 2 };
  const read = async () => (await ask("GET", "/tracks/" + id, { key: owner })).json();
  const { albumArtist, trackNumber, discNumber } = await read();
  assert.deepEqual({ albumArtist, trackNumber, discNumber }, placed);
  const listed = (await ask("GET", "/tracks?search=Placed%20" + run, { key: owner })).json();
  assert.deepEqual(
    listed.entries.map((entry) => [entry.albumArtist, entry.trackNumber, entry.discNumber]),
    [["Various Artists", 3, 2]],
  );
  // Read again, they are what they were, and nothing is recorded.
  assert.equal(await status("POST", "/tracks/" + id + "/tags", { key: owner }), 200);
  assert.deepEqual(
    (({ albumArtist, trackNumber, discNumber }) => ({ albumArtist, trackNumber, discNumber }))(
      await read(),
    ),
    placed,
  );
  assert.equal(await status("DELETE", "/tracks/" + id, { key: owner }), 204);
});

test("keeps a file's picture and length, and its picture until the last track that has it is gone", async () => {
  const [a, b, c] = ["a", "b", "c"].map((each) => "rc-" + run + "-pic-" + each);
  const [front, other] = [png("front"), png("other")];
  const put = (id, body) => status("PUT", "/tracks/" + id, { key: owner, body });
  // Two tracks of one cover, as an album's are, and a third with its own.
  assert.equal(await put(a, tune("Pic A " + run, front, 50)), 201);
  assert.equal(await put(b, tune("Pic B " + run, front, 60)), 201);
  assert.equal(await put(c, tune("Pic C " + run, other, 40)), 201);
  const read = async (id) => (await ask("GET", "/tracks/" + id, { key: owner })).json();
  const [first, second, third] = [await read(a), await read(b), await read(c)];
  assert.equal(first.title, "Pic A " + run);
  assert.match(first.picture, /^sha256-[0-9a-f]{64}$/);
  assert.equal(second.picture, first.picture);
  assert.notEqual(third.picture, first.picture);
  assert.ok(Math.abs(first.seconds - 50 * perFrame) < 1e-9, "a's length: " + first.seconds);
  assert.ok(Math.abs(third.seconds - 40 * perFrame) < 1e-9, "c's length: " + third.seconds);
  // The list says the same of each, and nothing of a track with neither.
  const entries = (
    await ask("GET", "/tracks?search=" + run + "&sort=length", { key: owner })
  ).json().entries;
  assert.deepEqual(
    entries.map((entry) => [entry.id, entry.picture]),
    [
      [c, third.picture],
      [a, first.picture],
      [b, first.picture],
      [seed, undefined],
    ],
  );
  assert.ok(!("seconds" in entries[3]), "the seed has a length");
  const down = await ask("GET", "/tracks?search=" + run + "&sort=length&order=desc", {
    key: owner,
  });
  assert.deepEqual(
    down.json().entries.map((entry) => entry.id),
    [b, a, c, seed],
  );

  const at = (hash) => "/pictures/" + hash;
  const sent = await ask("GET", at(first.picture), { key: owner });
  assert.equal(sent.status, 200);
  assert.deepEqual(sent.bytes, front);
  assert.equal(sent.headers.get("content-type"), "image/png");
  assert.equal(sent.headers.get("x-content-type-options"), "nosniff");
  assert.match(sent.headers.get("cache-control"), /immutable/);
  assert.deepEqual((await ask("GET", at(third.picture), { key: owner })).bytes, other);
  // A listener may see it; nobody and a stranger are told only that a key is asked for.
  const { key, id } = (await ask("POST", "/keys?listener=pic-" + run, { key: owner })).json();
  assert.deepEqual((await ask("GET", at(first.picture), { key })).bytes, front);
  assert.equal(await status("GET", at(first.picture)), 401);
  assert.equal(await status("GET", at(first.picture), { key: stranger }), 401);
  assert.equal(await status("DELETE", "/keys/" + id, { key: owner }), 204);
  // No picture has that hash, and audio is not to be had by this route.
  assert.equal(await status("GET", at("sha256-" + "0".repeat(64)), { key: owner }), 404);
  assert.equal(await status("GET", at(first.media), { key: owner }), 404);
  assert.equal(await status("GET", "/pictures/..%2F" + first.media, { key: owner }), 404);
  assert.equal(await status("PUT", at(first.picture), { key: owner, body: front }), 404);

  // Read again, the file says what it said.
  const again = await ask("POST", "/tracks/" + c + "/tags", { key: owner });
  assert.equal(again.status, 200);
  assert.equal(again.json().tags.picture, third.picture);
  assert.equal(await status("GET", at(third.picture), { key: owner }), 200);

  assert.equal(await status("DELETE", "/tracks/" + a, { key: owner }), 204);
  // The other track of that cover still has it.
  assert.deepEqual((await ask("GET", at(first.picture), { key: owner })).bytes, front);
  assert.equal(await status("DELETE", "/tracks/" + b, { key: owner }), 204);
  assert.equal(await status("GET", at(first.picture), { key: owner }), 404);
  assert.equal(await status("GET", at(third.picture), { key: owner }), 200);
  assert.equal(await status("DELETE", "/tracks/" + c, { key: owner }), 204);
  assert.equal(await status("GET", at(third.picture), { key: owner }), 404);
  assert.deepEqual(await listed(), [seed]);
});

test("gives a track a picture that stands when its file is read again, and takes it back", async () => {
  const [a, b] = ["a", "b"].map((each) => "rc-" + run + "-given-" + each);
  const [own, scan, second] = [png("own"), png("scan"), png("second")];
  const at = (hash) => "/pictures/" + hash;
  const read = async (id) => (await ask("GET", "/tracks/" + id, { key: owner })).json();
  const give = (id, body) => ask("PUT", "/tracks/" + id + "/picture", { key: owner, body });
  const held = (hash) => status("GET", at(hash), { key: owner });
  // One track whose file has a picture, and one whose file has none.
  assert.equal(
    await status("PUT", "/tracks/" + a, { key: owner, body: tune("Given A " + run, own, 30) }),
    201,
  );
  assert.equal(await status("PUT", "/tracks/" + b, { key: owner, body: seedBytes }), 201);
  const file = (await read(a)).picture;
  assert.equal(await held(file), 200);
  assert.ok(!("picture" in (await read(b))), "a file with no picture has one");

  // What is no picture is refused, whatever it is called, and so is one too large.
  assert.equal((await give(a, text("not a picture"))).status, 400);
  assert.equal((await give(a, seedBytes)).status, 400);
  const large = new Uint8Array(10 * 1024 * 1024 + 1);
  large.set(scan);
  assert.equal((await give(a, large)).status, 400);
  assert.equal((await read(a)).picture, file);
  assert.equal((await give("rc-" + run + "-nowhere", scan)).status, 404);

  const given = await give(a, scan);
  assert.equal(given.status, 200);
  const hash = given.json().picture;
  assert.match(hash, /^sha256-[0-9a-f]{64}$/);
  assert.notEqual(hash, file);
  // It is sent back as it came, as what its bytes are and not what the request called it.
  const back = await ask("GET", at(hash), { key: owner });
  assert.deepEqual(back.bytes, scan);
  assert.equal(back.headers.get("content-type"), "image/png");
  // The track and the list show it, and the file's own, shown by no track, is gone.
  assert.equal((await read(a)).picture, hash);
  const entries = (await ask("GET", "/tracks?search=Given%20A%20" + run, { key: owner })).json()
    .entries;
  assert.deepEqual(
    entries.map((entry) => [entry.id, entry.picture]),
    [[a, hash]],
  );
  assert.equal(await held(file), 404);
  // Given again, it is the same picture and nothing new is recorded.
  const again = await give(a, scan);
  assert.equal(again.json().picture, hash);
  assert.equal(again.json().version, given.json().version);

  // The same bytes given to another track are the same picture, kept once.
  assert.equal((await give(b, scan)).json().picture, hash);
  assert.equal((await read(b)).picture, hash);

  // Read again, the file says what it said of everything but its picture.
  const retagged = await ask("POST", "/tracks/" + a + "/tags", { key: owner });
  assert.equal(retagged.status, 200);
  assert.equal(retagged.json().tags.picture, hash);
  assert.equal((await read(a)).picture, hash);
  assert.equal((await read(a)).title, "Given A " + run);
  assert.equal(await held(file), 404);

  // Another given in its place: the first stays, since the other track shows it.
  const replaced = (await give(a, second)).json().picture;
  assert.notEqual(replaced, hash);
  assert.equal((await read(a)).picture, replaced);
  assert.equal(await held(hash), 200);

  // Taken back, the track shows its file's own again, and the one given is gone.
  const take = (id) => status("DELETE", "/tracks/" + id + "/picture", { key: owner });
  assert.equal(await take(a), 204);
  assert.equal((await read(a)).picture, file);
  assert.deepEqual((await ask("GET", at(file), { key: owner })).bytes, own);
  assert.equal(await held(replaced), 404);
  // Taken back again, nothing changes.
  const settled = (await ask("POST", "/tracks/" + a + "/tags", { key: owner })).json().version;
  assert.equal(await take(a), 204);
  assert.equal(
    (await ask("POST", "/tracks/" + a + "/tags", { key: owner })).json().version,
    settled,
  );
  assert.equal(await take("rc-" + run + "-nowhere"), 404);

  // A track whose file has none shows none, and the picture goes with the last to show it.
  assert.equal(await take(b), 204);
  assert.ok(!("picture" in (await read(b))), "a picture taken back is still shown");
  assert.equal(await held(hash), 404);

  // A given picture goes with its track.
  assert.equal((await give(b, scan)).status, 200);
  assert.equal(await held(hash), 200);
  assert.equal(await status("DELETE", "/tracks/" + b, { key: owner }), 204);
  assert.equal(await held(hash), 404);
  assert.equal(await status("DELETE", "/tracks/" + a, { key: owner }), 204);
  assert.equal(await held(file), 404);
});
