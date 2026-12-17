#!/usr/bin/env bun
// Imports a folder of music to one of Mleko's own servers
// (docs/adr/0028-importing-a-folder.md).
//
//   MLEKO_OWNER_KEY=…  bun packages/import/src/cli.ts <folder> <server> [--go]
//
// Without --go it says what it would do and sends nothing. The owner's key is read from
// the environment and from nowhere else: a key on a command line is kept by the shell.
import { stat } from "node:fs/promises";

import { plan } from "./plan.ts";
import { readFolder } from "./read.ts";
import { carryOut, held } from "./send.ts";

const usage = "Usage: MLEKO_OWNER_KEY=… mleko-import <folder> <server> [--go]";
const say = (line = "") => console.log(line);
const stop = (why: string): never => {
  console.error(why);
  process.exit(2);
};

const words = process.argv.slice(2);
const flags = words.filter((word) => word.startsWith("-"));
const [folder, server] = words.filter((word) => !word.startsWith("-"));
const unknown = flags.find((flag) => flag !== "--go");
if (unknown !== undefined) stop(`${unknown} is not known.\n${usage}`);
if (folder === undefined || server === undefined) stop(usage);
const key = process.env["MLEKO_OWNER_KEY"] ?? "";
if (key === "") stop("MLEKO_OWNER_KEY is not set. It is the server's owner key.");
if (!URL.canParse(server!)) stop(`${server} is not an address.`);
const there = await stat(folder!).catch(() => undefined);
if (there?.isDirectory() !== true) stop(`${folder} is not a folder.`);

const door = { server: server!, key };
const go = flags.includes("--go");
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const server_ = await held(door).catch((error: unknown) =>
  stop(`The server's list could not be read: ${error instanceof Error ? error.message : error}`),
);
const found = await readFolder(folder!);
const made = plan({ tracks: found.tracks, images: found.images, server: server_ });

say(`${count(found.tracks.length, "file")} of music in ${folder}`);
say(`  ${made.imports.length} to import`);
for (const each of made.imports) say(`    ${each.path}${each.cover ? `  + ${each.cover}` : ""}`);
say(`  ${made.covers.length} on the server to be given a cover`);
for (const each of made.covers) say(`    ${each.path}  + ${each.cover}  (${each.id})`);
say(`  ${made.held.length} the server has already`);
say(`  ${made.twins.length} the same as another file here`);
for (const each of made.twins) say(`    ${each.path}  = ${each.of}`);
say(`  ${found.passed.length} passed over`);
for (const each of found.passed) say(`    ${each.path}: ${each.why}`);

const todo = made.imports.length + made.covers.length;
if (!go) {
  say();
  say(todo === 0 ? "Nothing to do." : "Nothing was sent. Run it again with --go to do this.");
  process.exit(0);
}

say();
const outcome = await carryOut(door, folder!, made, (path, failure) =>
  say(failure === undefined ? `  in   ${path}` : `  FAIL ${path}: ${failure.what}: ${failure.why}`),
);
say();
say(
  `${count(outcome.imported, "track")} imported, ${count(outcome.covered, "cover")} given, ${outcome.failed.length} failed.`,
);
process.exit(outcome.failed.length === 0 ? 0 : 1);
