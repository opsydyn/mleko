// A folder on this machine, read for what the plan needs to know of it. Files are read
// one at a time and nothing is kept of one but its hash and what its tags say.
import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

import { pictureFrom, tagsIn } from "@mleko/audio/tags";

import { type Image, type Kind, kinds, type Track } from "./plan.ts";

/**
 * The largest file sent. The server holds a whole upload in memory to hash it and read
 * its tags. Deployed, it took three files of 60 MB at once, which is how they are sent,
 * and one of 100 MB alone; Cloudflare refuses a body over 100 MB before the server sees it
 * (docs/adr/0028-importing-a-folder.md).
 */
const largest = 60 * 1024 * 1024;

/** A file left alone, and why. */
interface Passed {
  readonly path: string;
  readonly why: string;
}

interface Folder {
  readonly tracks: ReadonlyArray<Track>;
  readonly images: ReadonlyArray<Image>;
  readonly passed: ReadonlyArray<Passed>;
}

const starts = (bytes: Uint8Array, at: number, text: string) =>
  [...text].every((letter, index) => bytes[at + index] === letter.charCodeAt(0));

/** Whether bytes begin as a file of the kind does: an extension alone says little. */
export const opensAs = (kind: Kind, bytes: Uint8Array): boolean => {
  if (kind === "flac") return starts(bytes, 0, "fLaC");
  if (kind === "wav") return starts(bytes, 0, "RIFF") && starts(bytes, 8, "WAVE");
  // An MP3 opens with a tag, or with a frame: eleven set bits.
  return starts(bytes, 0, "ID3") || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0);
};

const extensionOf = (name: string) => name.slice(name.lastIndexOf(".") + 1).toLowerCase();
const pictures = new Set(["jpg", "jpeg", "png", "gif", "webp"]);
const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(0)} MB`;

/** Every file under a folder, as paths from it with `/` between their parts, in order. */
const filesUnder = async (root: string, within = ""): Promise<ReadonlyArray<string>> => {
  const entries = await readdir(join(root, within), { withFileTypes: true });
  const found: Array<string> = [];
  for (const entry of entries.toSorted((a, b) => (a.name < b.name ? -1 : 1))) {
    // What a system keeps beside a file for itself is not the owner's music.
    if (entry.name.startsWith(".")) continue;
    const path = within === "" ? entry.name : `${within}/${entry.name}`;
    if (entry.isDirectory()) found.push(...(await filesUnder(root, path)));
    else if (entry.isFile()) found.push(path);
  }
  return found;
};

/** Reads a folder and all under it. A file of music over `limit` bytes is passed over. */
export const readFolder = async (root: string, limit = largest): Promise<Folder> => {
  const tracks: Array<Track> = [];
  const images: Array<Image> = [];
  const passed: Array<Passed> = [];
  for (const path of await filesUnder(root)) {
    const extension = extensionOf(path);
    const kind = kinds.find((each) => each === extension);
    const picture = pictures.has(extension);
    if (kind === undefined && !picture) {
      passed.push({ path, why: "not a kind of file the Player plays" });
      continue;
    }
    const { size } = await stat(join(root, path));
    if (kind !== undefined && size > limit) {
      passed.push({ path, why: `${megabytes(size)}, over the ${megabytes(limit)} taken` });
      continue;
    }
    const bytes = new Uint8Array(await readFile(join(root, path)));
    if (kind === undefined) {
      // A picture the server would refuse is no cover. It is not music either, and is
      // not listed: a folder of scans would bury what matters.
      if (pictureFrom(bytes) !== undefined) images.push({ path });
      continue;
    }
    if (!opensAs(kind, bytes)) {
      passed.push({ path, why: `named .${extension}, and does not begin as one` });
      continue;
    }
    const tags = tagsIn(bytes);
    tracks.push({
      path,
      hash: `sha256-${createHash("sha256").update(bytes).digest("hex")}`,
      kind,
      titled: tags.title !== undefined && tags.title.trim() !== "",
      pictured: tags.picture !== undefined,
    });
  }
  return { tracks, images, passed };
};
