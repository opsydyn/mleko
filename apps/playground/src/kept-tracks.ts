import { Effect, Exit, Option, Schema, Stream } from "effect";
import { fileName, SourceFailure, trackKey, type Arriving, type SourceTrack } from "./music-source";

// The tracks the Player has played, kept whole in the browser's own storage, so that a
// track heard again needs no network at all (docs/adr/0032-listening-like-a-streaming-service.md,
// "Slice 2's second half"). Each file is a response in Cache Storage, under an address
// made up for it and never sent anywhere. A small index beside it, in local storage, says
// how big each is and when it was last played: past the size the listener set, the least
// lately played go first. Storage that is missing or refuses is never an error: nothing is
// kept, and every track comes from its source as before.

/** The sizes a listener can keep, in bytes, and the one kept at first. */
export const keptSizes = [1e9, 2e9, 5e9, 10e9] as const;
const firstSize = 2e9;

const cacheName = "mleko-tracks";
const indexKey = "mleko/kept-tracks";
const sizeKey = "mleko/kept-size";
// The header a kept file's length is written under: Cache Storage keeps a response's
// headers as they were given.
const lengthHeader = "x-mleko-bytes";

const Entry = Schema.Struct({ bytes: Schema.Number, played: Schema.Number });
const Index = Schema.Record(Schema.String, Entry);
type Index = typeof Index.Type;
const readIndex = Schema.decodeUnknownOption(Schema.fromJsonString(Index));

/** What is kept: how many bytes, of how many allowed, in how many tracks. */
type KeptUsage = { readonly used: number; readonly size: number; readonly tracks: number };

/**
 * What a track's file is kept under: its hash, where its source gave one, which names the
 * file wherever it is held (docs/adr/0031-a-track-on-any-source.md). Otherwise its source
 * and id, but only where the source said how big the file is, so a file the source has
 * since replaced is not taken for it.
 */
export const keptName = (track: SourceTrack) =>
  track.same.sha256 !== undefined
    ? `sha256-${track.same.sha256}`
    : track.bytes !== undefined
      ? trackKey(track.ref)
      : undefined;

/** Which kept files go so that the rest fit in `size`: the least lately played first. */
export const overflowing = (index: Index, size: number): ReadonlyArray<string> => {
  const byAge = Object.entries(index).sort(([, a], [, b]) => a.played - b.played);
  let used = byAge.reduce((sum, [, entry]) => sum + entry.bytes, 0);
  const gone: Array<string> = [];
  for (const [name, entry] of byAge) {
    if (used <= size) break;
    gone.push(name);
    used -= entry.bytes;
  }
  return gone;
};

/** Where kept tracks are held: the browser's own storage, unless a test gives its own. */
type Place = {
  readonly caches: CacheStorage | undefined;
  readonly storage: Storage | undefined;
  readonly now: () => number;
  /** Asks the browser not to clear what is kept without asking the listener. */
  readonly persist: () => void;
};

const inTheBrowser = (): Place => ({
  caches: globalThis.caches,
  storage: globalThis.localStorage,
  now: () => Date.now(),
  persist: () => {
    void globalThis.navigator?.storage?.persist?.().catch(() => false);
  },
});

/** The kept tracks of `place`: found, kept, counted, resized and cleared. */
export const keptTracks = (place: Place = inTheBrowser()) => {
  const address = (name: string) => `https://kept.mleko.invalid/${encodeURIComponent(name)}`;
  const indexed = (): Index =>
    Option.getOrElse(readIndex(place.storage?.getItem(indexKey) ?? "{}"), () => ({}));
  const write = (index: Index) => {
    try {
      place.storage?.setItem(indexKey, JSON.stringify(index));
    } catch {
      // Local storage full or refused: the files stay, and are counted again from the cache.
    }
  };
  const size = () => {
    const set = Number(place.storage?.getItem(sizeKey) ?? firstSize);
    return keptSizes.some((one) => one === set) ? set : firstSize;
  };
  // The tracks being kept now: each settles once its file is in the cache, or is not.
  const saving = new Set<Promise<void>>();
  const shelf = () =>
    place.caches === undefined ? Promise.resolve(undefined) : place.caches.open(cacheName);

  /** Clears out what no longer fits in the size set, and writes the index. */
  const fitted = async (cache: Cache, index: Index) => {
    const kept: Record<string, typeof Entry.Type> = { ...index };
    for (const name of overflowing(kept, size())) {
      await cache.delete(address(name));
      delete kept[name];
    }
    write(kept);
  };

  /** Keeps `body` as the file `name`, once all of it has come; nothing, if it breaks. */
  const stored = async (name: string, contentType: string, bytes: number, body: ReadableStream) => {
    const cache = await shelf();
    if (cache === undefined) return;
    const headers = { "content-type": contentType, [lengthHeader]: String(bytes) };
    await cache.put(address(name), new Response(body, { headers }));
    const index = indexed();
    if (Object.keys(index).length === 0) place.persist();
    await fitted(cache, { ...index, [name]: { bytes, played: place.now() } });
  };

  /** How much is kept, counted from the cache itself, so the index follows what it holds. */
  const counted = async (): Promise<KeptUsage> => {
    const cache = await shelf();
    if (cache === undefined) return { used: 0, size: size(), tracks: 0 };
    const index = indexed();
    const held: Record<string, typeof Entry.Type> = {};
    for (const request of await cache.keys()) {
      const name = decodeURIComponent(new URL(request.url).pathname.slice(1));
      const known = index[name];
      if (known !== undefined) held[name] = known;
      else {
        const found = await cache.match(request);
        held[name] = { bytes: Number(found?.headers.get(lengthHeader) ?? 0), played: 0 };
      }
    }
    write(held);
    const entries = Object.values(held);
    return {
      used: entries.reduce((sum, entry) => sum + entry.bytes, 0),
      size: size(),
      tracks: entries.length,
    };
  };

  const settled = <A>(work: () => Promise<A>, otherwise: A) =>
    Effect.tryPromise({ try: work, catch: () => "Storage refused" as const }).pipe(
      Effect.orElseSucceed(() => otherwise),
    );
  const nothing: KeptUsage = { used: 0, size: firstSize, tracks: 0 };

  return {
    /**
     * The track's file, if it is kept whole: read as it is played, as a source's audio
     * is. It counts as played now. A kept file of another length than the source says is
     * the file the source had before, and is let go.
     */
    find: (track: SourceTrack) =>
      settled(async (): Promise<Option.Option<Arriving>> => {
        const name = keptName(track);
        const cache = name === undefined ? undefined : await shelf();
        if (name === undefined || cache === undefined) return Option.none();
        const found = await cache.match(address(name));
        const bytes = Number(found?.headers.get(lengthHeader));
        if (found?.body == null || (track.bytes !== undefined && bytes !== track.bytes)) {
          if (found !== undefined) await cache.delete(address(name));
          return Option.none();
        }
        const index = indexed();
        write({ ...index, [name]: { bytes, played: place.now() } });
        const body = found.body;
        return Option.some({
          name: fileName(track),
          contentType: found.headers.get("content-type") ?? "",
          total: Option.some(bytes),
          bytes: Stream.fromReadableStream({
            evaluate: () => body,
            onError: () =>
              new SourceFailure({ reason: "The kept copy of the track could not be read" }),
          }),
        });
      }, Option.none()),
    /**
     * The track's audio as it comes, kept as it is read: the same bytes go to the deck and
     * to the cache. Only a file read whole, to the length its source gave, is kept. A
     * track with no name to keep it under, of no known length, or larger than the size
     * set, is read as it is and not kept.
     */
    keep: (track: SourceTrack, take: Arriving): Arriving => {
      const name = keptName(track);
      if (
        name === undefined ||
        place.caches === undefined ||
        Option.isNone(take.total) ||
        take.total.value > size()
      )
        return take;
      const total = take.total.value;
      return {
        ...take,
        bytes: Stream.suspend(() => {
          let pipe: ReadableStreamDefaultController<Uint8Array> | undefined;
          const body = new ReadableStream<Uint8Array>({
            start: (controller) => {
              pipe = controller;
            },
          });
          let written = 0;
          let open = true;
          const saved = stored(name, take.contentType, total, body).catch(() => undefined);
          saving.add(saved);
          void saved.finally(() => saving.delete(saved));
          const end = (whole: boolean) => {
            if (!open) return;
            open = false;
            if (whole) pipe?.close();
            else pipe?.error(new Error("The track did not come whole"));
          };
          return take.bytes.pipe(
            Stream.mapArray((pieces) => {
              for (const piece of pieces) {
                if (open) pipe?.enqueue(piece.slice());
                written += piece.length;
              }
              return pieces;
            }),
            Stream.onExit((exit) =>
              Effect.sync(() => end(Exit.isSuccess(exit) && written === total)),
            ),
          );
        }),
      };
    },
    /**
     * Whether the track would be kept if it were read: it has a name to be kept under,
     * a length that fits in the size set, and the browser keeps anything at all.
     */
    keeps: (track: SourceTrack) =>
      place.caches !== undefined &&
      keptName(track) !== undefined &&
      track.bytes !== undefined &&
      track.bytes <= size(),
    /** Waits for every track being kept now to be in the cache, or to have failed to be. */
    saved: settled(async () => {
      await Promise.all(saving);
    }, undefined),
    /** Whether the track is kept whole already, without counting it as played. */
    holds: (track: SourceTrack) =>
      settled(async () => {
        const name = keptName(track);
        const cache = name === undefined ? undefined : await shelf();
        if (name === undefined || cache === undefined) return false;
        const found = await cache.match(address(name));
        const bytes = Number(found?.headers.get(lengthHeader));
        return found !== undefined && (track.bytes === undefined || bytes === track.bytes);
      }, false),
    /**
     * How much is kept, of how much allowed, in how many tracks: counted once every track
     * being kept now is in the cache, or has failed to be.
     */
    usage: settled(async () => {
      await Promise.all(saving);
      return counted();
    }, nothing),
    /** Keeps no more than `bytes` from now on, letting the least lately played go. */
    resize: (bytes: number) =>
      settled(async () => {
        if (keptSizes.some((one) => one === bytes)) place.storage?.setItem(sizeKey, String(bytes));
        const cache = await shelf();
        if (cache !== undefined) await fitted(cache, indexed());
        return counted();
      }, nothing),
    /** Lets every kept track go. */
    clear: settled(async () => {
      await place.caches?.delete(cacheName);
      write({});
      return counted();
    }, nothing),
  };
};

export type KeptTracks = ReturnType<typeof keptTracks>;
