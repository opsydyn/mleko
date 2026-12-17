// The command itself, run against the server in workerd on this machine
// (docs/adr/0028-importing-a-folder.md). The plan's own tests never touch a disk or a
// server, so this writes a folder, starts the server as `bun run dev` does, on a stage of
// its own, and runs the command as an owner would. Nothing is deployed and no account is
// needed. Every file it writes carries the run's own mark, and every track is removed.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const run = randomBytes(4).toString("hex");
const owner = randomBytes(32).toString("hex");
const work = mkdtempSync(join(tmpdir(), "mleko-import-"));
const folder = join(work, "music");

/** Bytes that begin as an MP3's frame does, and are this run's alone. */
const mp3 = (words) =>
  Buffer.from([0xff, 0xfb, 0x90, 0, ...Buffer.from(`${words} ${run} `.repeat(40))]);
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Buffer.from(run)]);
const hashOf = (bytes) => "sha256-" + createHash("sha256").update(bytes).digest("hex");
const idOf = (bytes) => "t-" + hashOf(bytes).slice(7, 23);

const files = {
  "Album/01 One.mp3": mp3("one"),
  "Album/02 Two.mp3": mp3("two"),
  "Album/cover.png": png,
  "Album/notes.txt": Buffer.from("not music"),
  "Loose/Three.mp3": mp3("three"),
  "Loose/Refused.mp3": mp3("refused"),
  "Loose/Copy of One.mp3": mp3("one"),
  "Loose/Not really.flac": Buffer.from("an mp3 renamed, perhaps"),
};
const refused = idOf(files["Loose/Refused.mp3"]);

let server;
let base;

/** Starts the server and answers with its address once it says it is ready. */
const started = () =>
  new Promise((resolve, reject) => {
    writeFileSync(join(work, "env"), "MLEKO_OWNER_KEY=" + owner + "\n", { mode: 0o600 });
    // Its own process group, so that workerd is stopped with it.
    server = spawn(
      "bunx",
      ["alchemy", "dev", "--stage", "import_check", "--env-file", join(work, "env"), "--no-input"],
      { cwd: join(here, "../../infra/server"), detached: true, stdio: ["ignore", "pipe", "pipe"] },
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

const ask = async (method, path, body) => {
  const response = await fetch(base + path, {
    method,
    body,
    headers: { authorization: "Bearer " + owner, "content-type": "audio/mpeg" },
  });
  return { status: response.status, json: await response.json().catch(() => undefined) };
};
/** This run's tracks on the server, by the hash of each one's file. */
const listed = async () => {
  const mine = new Set(Object.values(files).map(hashOf));
  const all = (await ask("GET", "/tracks?take=200")).json.entries;
  return new Map(all.filter((entry) => mine.has(entry.media)).map((entry) => [entry.media, entry]));
};
/** Runs the command as an owner would, and gives what it said and how it ended. */
const command = (words, key = owner) => {
  const ran = spawnSync("bun", [join(here, "src/cli.ts"), ...words], {
    encoding: "utf8",
    env: { ...process.env, MLEKO_OWNER_KEY: key },
  });
  return { code: ran.status, said: ran.stdout + ran.stderr };
};

before(
  async () => {
    for (const [path, bytes] of Object.entries(files)) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), bytes);
    }
    base = await started();
    // Another file already has the id one of the folder's would be given: the server
    // refuses that one, as it would any import it cannot record.
    assert.equal((await ask("PUT", "/tracks/" + refused, mp3("in the way"))).status, 201);
  },
  { timeout: 120_000 },
);

after(async () => {
  if (base !== undefined) {
    const all = (await ask("GET", "/tracks?take=200")).json.entries;
    for (const entry of all) await ask("DELETE", "/tracks/" + entry.id);
  }
  if (server?.pid !== undefined) process.kill(-server.pid, "SIGTERM");
  rmSync(work, { recursive: true, force: true });
});

test("asked plainly, it says what it would do and sends nothing", async () => {
  const { code, said } = command([folder, base]);
  assert.equal(code, 0, said);
  assert.match(said, /5 files of music/);
  assert.match(said, /4 to import/);
  assert.match(said, /Album\/01 One\.mp3 {2}\+ Album\/cover\.png/);
  assert.match(said, /Loose\/Copy of One\.mp3 {2}= Album\/01 One\.mp3/);
  assert.match(said, /Album\/notes\.txt: not a kind of file the Player plays/);
  assert.match(said, /Loose\/Not really\.flac: named \.flac, and does not begin as one/);
  assert.match(said, /Nothing was sent/);
  assert.doesNotMatch(said, new RegExp(owner));
  assert.equal((await listed()).size, 0);
});

test("told to go, it imports what it can and says what the server refused", async () => {
  const { code, said } = command([folder, base, "--go"]);
  assert.equal(code, 1, said);
  assert.match(said, /3 tracks imported, 2 covers given, 1 failed/);
  assert.match(said, /FAIL Loose\/Refused\.mp3: import: 409/);

  const there = await listed();
  const [one, two, three] = ["Album/01 One.mp3", "Album/02 Two.mp3", "Loose/Three.mp3"].map(
    (path) => there.get(hashOf(files[path])),
  );
  // Ids from the files' bytes, and titles from their names where the tags have none.
  assert.equal(one.id, idOf(files["Album/01 One.mp3"]));
  assert.deepEqual([one.title, two.title, three.title], ["01 One", "02 Two", "Three"]);
  // The folder's cover on its own tracks, the same picture for both, and on no other.
  assert.equal(one.picture, hashOf(png));
  assert.equal(two.picture, hashOf(png));
  assert.equal(three.picture, undefined);
  assert.equal(there.size, 3);
});

test("run again, it sends nothing the server has", async () => {
  const before = await listed();
  const { code, said } = command([folder, base, "--go"]);
  assert.match(said, /1 to import/);
  assert.match(said, /3 the server has already/);
  assert.match(said, /0 tracks imported, 0 covers given, 1 failed/);
  assert.equal(code, 1);
  assert.deepEqual(await listed(), before);
});

test("a cover that did not arrive is given by running it again", async () => {
  const one = (await listed()).get(hashOf(files["Album/01 One.mp3"]));
  assert.equal((await ask("DELETE", "/tracks/" + one.id + "/picture")).status, 204);
  const { said } = command([folder, base, "--go"]);
  assert.match(said, /1 on the server to be given a cover/);
  assert.match(said, /0 tracks imported, 1 cover given/);
  assert.equal((await listed()).get(one.media).picture, hashOf(png));
});

test("without the owner's key, or with a wrong one, it sends nothing and says why", () => {
  const none = command([folder, base, "--go"], "");
  assert.equal(none.code, 2);
  assert.match(none.said, /MLEKO_OWNER_KEY is not set/);
  const wrong = command([folder, base, "--go"], "mleko_" + "0".repeat(64));
  assert.equal(wrong.code, 2);
  assert.match(wrong.said, /The server's list could not be read: 40[13]/);
  assert.equal(command([join(folder, "nowhere"), base]).code, 2);
  assert.equal(command([folder, base, "--force"]).code, 2);
});
