// What importing a folder would do, worked out from what was read of the folder and what
// the server says it has (docs/adr/0028-importing-a-folder.md). Nothing here touches a
// disk or a network: the same plan can be made for a folder dropped on a page.

/** The kinds of file the Player can play, and so the only ones imported. */
export const kinds = ["mp3", "flac", "wav"] as const;
export type Kind = (typeof kinds)[number];

/** What the server is told a file of each kind is. */
export const contentTypes: Readonly<Record<Kind, string>> = {
  mp3: "audio/mpeg",
  flac: "audio/flac",
  wav: "audio/wav",
};

/** A file of music found in the folder, and what was read of it. */
export interface Track {
  /** Where it is, from the folder given, with `/` between its parts. */
  readonly path: string;
  /** Its bytes' SHA-256, as the server names a file: `sha256-` and 64 hex digits. */
  readonly hash: string;
  readonly kind: Kind;
  /** Whether its tags give it a title. */
  readonly titled: boolean;
  /** Whether it has a picture of its own, in its tags. */
  readonly pictured: boolean;
}

/** A picture found in the folder that the server would take: of a kind and a size it keeps. */
export interface Image {
  readonly path: string;
}

/** A track the server has: its id there, and whether it shows a picture. */
export interface Held {
  readonly id: string;
  readonly pictured: boolean;
}

/** A file to send, as a new track. */
export interface Import {
  readonly path: string;
  readonly id: string;
  readonly contentType: string;
  /** The name to give a track whose tags have none: its file's, without the extension. */
  readonly title?: string;
  /** The picture to give it once it is in, where it has none of its own. */
  readonly cover?: string;
}

/** A picture to give a track the server has already, and shows none for. */
export interface Cover {
  readonly path: string;
  readonly id: string;
  readonly cover: string;
}

export interface Plan {
  readonly imports: ReadonlyArray<Import>;
  readonly covers: ReadonlyArray<Cover>;
  /** Files the server has already, by their bytes, with nothing to give them. */
  readonly held: ReadonlyArray<string>;
  /** Files with the same bytes as one earlier in the folder, which is the one sent. */
  readonly twins: ReadonlyArray<{ readonly path: string; readonly of: string }>;
}

const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
/** A file's name without its extension. */
export const stemOf = (path: string) => {
  const name = nameOf(path);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
};

/** The id of the track a file is: the same for the same bytes, wherever the file is. */
export const idOf = (hash: string) => `t-${hash.slice("sha256-".length, "sha256-".length + 16)}`;

/** The names a folder's cover goes by, the likeliest first. */
const coverNames = ["cover", "folder", "front"];
const byPath = (a: { readonly path: string }, b: { readonly path: string }) =>
  a.path < b.path ? -1 : a.path > b.path ? 1 : 0;

/**
 * The picture that stands for a folder: one named for the front, or the only one there
 * is. Several pictures and none so named say nothing of which is the front, and none is
 * chosen.
 */
export const coverIn = (images: ReadonlyArray<Image>): string | undefined => {
  const sorted = images.toSorted(byPath);
  for (const name of coverNames) {
    const named = sorted.find((image) => stemOf(image.path).toLowerCase() === name);
    if (named !== undefined) return named.path;
  }
  return sorted.length === 1 ? sorted[0]!.path : undefined;
};

/**
 * What to send. A file the server has is not sent again, whatever it is called there. A
 * file with no picture of its own is given its folder's cover, whether it is new or the
 * server has it and shows none: so an import that stopped between a track and its cover
 * is finished by running it again.
 */
export const plan = (found: {
  readonly tracks: ReadonlyArray<Track>;
  readonly images: ReadonlyArray<Image>;
  /** The tracks the server has, by the hash of each one's file. */
  readonly server: ReadonlyMap<string, ReadonlyArray<Held>>;
}): Plan => {
  const inFolder = new Map<string, Array<Image>>();
  for (const image of found.images) {
    const folder = folderOf(image.path);
    inFolder.set(folder, [...(inFolder.get(folder) ?? []), image]);
  }
  const covers = new Map<string, string | undefined>();
  const coverFor = (track: Track) => {
    if (track.pictured) return undefined;
    const folder = folderOf(track.path);
    if (!covers.has(folder)) covers.set(folder, coverIn(inFolder.get(folder) ?? []));
    return covers.get(folder);
  };

  const out = {
    imports: [] as Array<Import>,
    covers: [] as Array<Cover>,
    held: [] as Array<string>,
    twins: [] as Array<{ path: string; of: string }>,
  };
  const first = new Map<string, string>();
  for (const track of found.tracks.toSorted(byPath)) {
    const earlier = first.get(track.hash);
    if (earlier !== undefined) {
      out.twins.push({ path: track.path, of: earlier });
      continue;
    }
    first.set(track.hash, track.path);
    const cover = coverFor(track);
    const there = found.server.get(track.hash);
    if (there === undefined) {
      out.imports.push({
        path: track.path,
        id: idOf(track.hash),
        contentType: contentTypes[track.kind],
        ...(track.titled ? {} : { title: stemOf(track.path) }),
        ...(cover === undefined ? {} : { cover }),
      });
      continue;
    }
    const bare = there.filter((held) => !held.pictured);
    if (cover === undefined || bare.length === 0) {
      out.held.push(track.path);
      continue;
    }
    for (const held of bare) out.covers.push({ path: track.path, id: held.id, cover });
  }
  return out;
};
