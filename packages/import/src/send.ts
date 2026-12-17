// What is said to the server: its list read, a file imported, a picture given.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { Cover, Held, Import, Plan } from "./plan.ts";

/** A server and the owner's key for it. */
interface Door {
  readonly server: string;
  readonly key: string;
}

/** Something that did not go in, and what the server or the network said. */
interface Failure {
  readonly path: string;
  readonly what: "import" | "cover";
  readonly why: string;
}

interface Outcome {
  readonly imported: number;
  readonly covered: number;
  readonly failed: ReadonlyArray<Failure>;
}

/** How many files are in flight at once. Each is a whole file in the Worker's memory. */
const atOnce = 3;

const ask = async (
  door: Door,
  method: string,
  path: string,
  body?: Uint8Array<ArrayBuffer>,
  type?: string,
) => {
  const response = await fetch(new URL(path, door.server), {
    method,
    headers: {
      authorization: `Bearer ${door.key}`,
      ...(type === undefined ? {} : { "content-type": type }),
    },
    ...(body === undefined ? {} : { body }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${response.status} ${text.slice(0, 200)}`.trim());
  return text;
};

/** Every track the server has, by the hash of its file. */
export const held = async (door: Door): Promise<ReadonlyMap<string, ReadonlyArray<Held>>> => {
  const all = new Map<string, Array<Held>>();
  let after: string | null = null;
  do {
    const query: string = after === null ? "" : `&after=${encodeURIComponent(after)}`;
    const page: {
      readonly entries: ReadonlyArray<{ id: string; media: string; picture?: string }>;
      readonly cursor: string | null;
    } = JSON.parse(await ask(door, "GET", `/tracks?take=200${query}`));
    for (const entry of page.entries)
      all.set(entry.media, [
        ...(all.get(entry.media) ?? []),
        { id: entry.id, pictured: entry.picture !== undefined },
      ]);
    after = page.entries.length === 0 ? null : page.cursor;
  } while (after !== null);
  return all;
};

const said = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Carries a plan out, a few files at a time. A file that fails is told of and the rest
 * go on. A track's cover is given only once the track is in.
 */
export const carryOut = async (
  door: Door,
  root: string,
  plan: Plan,
  done: (path: string, failure?: Failure) => void = () => {},
): Promise<Outcome> => {
  const failed: Array<Failure> = [];
  let [imported, covered] = [0, 0];
  const fail = (path: string, what: Failure["what"], error: unknown) => {
    const failure = { path, what, why: said(error) };
    failed.push(failure);
    done(path, failure);
  };
  const cover = async (given: Cover) => {
    try {
      const picture = new Uint8Array(await readFile(join(root, given.cover)));
      await ask(door, "PUT", `/tracks/${given.id}/picture`, picture, "application/octet-stream");
      covered += 1;
      return true;
    } catch (error) {
      fail(given.path, "cover", error);
      return false;
    }
  };
  const one = async (sent: Import) => {
    try {
      const title = sent.title === undefined ? "" : `?title=${encodeURIComponent(sent.title)}`;
      const bytes = new Uint8Array(await readFile(join(root, sent.path)));
      await ask(door, "PUT", `/tracks/${sent.id}${title}`, bytes, sent.contentType);
      imported += 1;
    } catch (error) {
      return fail(sent.path, "import", error);
    }
    const whole = sent.cover === undefined || (await cover({ ...sent, cover: sent.cover }));
    if (whole) done(sent.path);
  };
  const work: Array<() => Promise<unknown>> = [
    ...plan.imports.map((sent) => () => one(sent)),
    ...plan.covers.map((given) => async () => {
      if (await cover(given)) done(given.path);
    }),
  ];
  let next = 0;
  const hand = async () => {
    while (next < work.length) await work[next++]!();
  };
  await Promise.all(Array.from({ length: atOnce }, hand));
  return { imported, covered, failed };
};
