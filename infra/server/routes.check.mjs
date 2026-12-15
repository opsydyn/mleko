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
  ["GET", "/tracks/" + seed],
  ["GET", "/tracks/" + seed + "/audio"],
  ["HEAD", "/tracks/" + seed + "/audio"],
  ["PUT", "/tracks/rc-" + run + "-refused"],
  ["POST", "/tracks/" + seed + "/tags"],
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
  assert.equal(await status("GET", "/nowhere", { key }), 404);

  const theOwners = routes.filter(
    ([method, path]) => ["PUT", "POST", "DELETE"].includes(method) || path === "/keys",
  );
  assert.equal(theOwners.length, 6);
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
  for (const sort of ["artist", "album", "genre", "year", "format"])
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
  assert.equal(await status("DELETE", "/tracks/" + a, { key: owner }), 204);
  assert.deepEqual(await audio(c), two);
  assert.equal(await status("DELETE", "/tracks/" + c, { key: owner }), 204);
  assert.deepEqual(await listed(), [seed]);
  assert.deepEqual(await audio(seed), seedBytes);
});
