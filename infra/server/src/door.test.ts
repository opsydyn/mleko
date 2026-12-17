import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import * as fc from "fast-check";

import { type Actor, listener, ListenerId, owner } from "./actor.ts";
import {
  Asked,
  bearer,
  keyIdOf,
  keyPrefix,
  needs,
  newKey,
  ownerKeyLength,
  routeOf,
  ruling,
} from "./door.ts";
import { actorFor, type Ring } from "./keys.ts";

const methods = ["GET", "HEAD", "PUT", "POST", "DELETE", "PATCH"] as const;
const everything: ReadonlyArray<Asked> = [
  Asked.Preflight(),
  Asked.Server(),
  Asked.ListTracks(),
  Asked.ListFacets(),
  Asked.ListAlbums(),
  Asked.ListArtists(),
  Asked.StoreTrack({ id: "t" }),
  Asked.ReadTrack({ id: "t" }),
  Asked.RetagTrack({ id: "t" }),
  Asked.GivePicture({ id: "t" }),
  Asked.WithdrawPicture({ id: "t" }),
  Asked.TrackAudio({ id: "t" }),
  Asked.ReadPicture({ hash: "h" }),
  Asked.RemoveTrack({ id: "t" }),
  Asked.IssueKey(),
  Asked.ListKeys(),
  Asked.RevokeKey({ id: "k" }),
  Asked.Nothing(),
];
const nobody = Option.none<Actor>();
const ada = Option.some(listener("ada"));
const theOwner = Option.some(owner);

describe("what a request asks for", () => {
  it("names each route the server has", () => {
    expect(routeOf("GET", "/")).toEqual(Asked.Server());
    expect(routeOf("GET", "/tracks")).toEqual(Asked.ListTracks());
    expect(routeOf("GET", "/tracks/")).toEqual(Asked.ListTracks());
    expect(routeOf("GET", "/facets")).toEqual(Asked.ListFacets());
    // Under `/tracks` it is a track of that name, as any other word is.
    expect(routeOf("GET", "/tracks/facets")).toEqual(Asked.ReadTrack({ id: "facets" }));
    expect(routeOf("POST", "/facets")).toEqual(Asked.Nothing());
    expect(routeOf("GET", "/facets/genre")).toEqual(Asked.Nothing());
    expect(routeOf("GET", "/albums")).toEqual(Asked.ListAlbums());
    expect(routeOf("GET", "/artists/")).toEqual(Asked.ListArtists());
    // An album or artist has no address of its own: it is asked for by name, in a query.
    expect(routeOf("GET", "/albums/Spoon")).toEqual(Asked.Nothing());
    expect(routeOf("PUT", "/artists")).toEqual(Asked.Nothing());
    expect(routeOf("PUT", "/tracks/t-1")).toEqual(Asked.StoreTrack({ id: "t-1" }));
    expect(routeOf("GET", "/tracks/t-1")).toEqual(Asked.ReadTrack({ id: "t-1" }));
    expect(routeOf("POST", "/tracks/t-1/tags")).toEqual(Asked.RetagTrack({ id: "t-1" }));
    expect(routeOf("PUT", "/tracks/t-1/picture")).toEqual(Asked.GivePicture({ id: "t-1" }));
    expect(routeOf("DELETE", "/tracks/t-1/picture")).toEqual(Asked.WithdrawPicture({ id: "t-1" }));
    expect(routeOf("GET", "/tracks/t-1/audio")).toEqual(Asked.TrackAudio({ id: "t-1" }));
    expect(routeOf("HEAD", "/tracks/t-1/audio")).toEqual(Asked.TrackAudio({ id: "t-1" }));
    expect(routeOf("DELETE", "/tracks/t-1")).toEqual(Asked.RemoveTrack({ id: "t-1" }));
    expect(routeOf("POST", "/keys")).toEqual(Asked.IssueKey());
    expect(routeOf("GET", "/keys")).toEqual(Asked.ListKeys());
    expect(routeOf("DELETE", "/keys/abc")).toEqual(Asked.RevokeKey({ id: "abc" }));
  });

  it("reads an id as it was written, and names nothing for one it cannot read", () => {
    expect(routeOf("GET", "/tracks/a%20b")).toEqual(Asked.ReadTrack({ id: "a b" }));
    expect(routeOf("GET", "/tracks/%E0%A4%A")).toEqual(Asked.Nothing());
    expect(routeOf("GET", "/tracks//audio")).toEqual(Asked.Nothing());
  });

  it("names nothing for a method a route does not take, or a path it does not have", () => {
    expect(routeOf("POST", "/tracks/t-1")).toEqual(Asked.Nothing());
    expect(routeOf("DELETE", "/tracks")).toEqual(Asked.Nothing());
    expect(routeOf("DELETE", "/tracks/t-1/audio")).toEqual(Asked.Nothing());
    expect(routeOf("DELETE", "/tracks/t-1/tags")).toEqual(Asked.Nothing());
    expect(routeOf("PUT", "/tracks/t-1/audio")).toEqual(Asked.Nothing());
    expect(routeOf("GET", "/tracks/t-1/tags")).toEqual(Asked.Nothing());
    // A track's picture is read by its hash, at `/pictures`, and never by its track.
    expect(routeOf("GET", "/tracks/t-1/picture")).toEqual(Asked.Nothing());
    expect(routeOf("POST", "/tracks/t-1/picture")).toEqual(Asked.Nothing());
    expect(routeOf("PUT", "/tracks/t-1/picture/more")).toEqual(Asked.Nothing());
    expect(routeOf("GET", "/tracks/t-1/audio/more")).toEqual(Asked.Nothing());
    expect(routeOf("POST", "/")).toEqual(Asked.Nothing());
    expect(routeOf("GET", "/keys/abc")).toEqual(Asked.Nothing());
    expect(routeOf("DELETE", "/keys")).toEqual(Asked.Nothing());
    expect(routeOf("POST", "/keys/abc/again")).toEqual(Asked.Nothing());
    expect(routeOf("GET", "/elsewhere")).toEqual(Asked.Nothing());
  });

  it("names a preflight for OPTIONS alone, whatever the path", () =>
    fc.assert(
      fc.property(fc.constantFrom(...methods), fc.webPath(), (method, path) => {
        expect(routeOf("OPTIONS", path)).toEqual(Asked.Preflight());
        expect(routeOf(method, path)._tag).not.toBe("Preflight");
      }),
    ));
});

describe("who may ask", () => {
  it("answers nobody but a preflight", () => {
    for (const asked of everything)
      expect(ruling(asked, nobody), asked._tag).toBe(
        asked._tag === "Preflight" ? "Answer" : "Unknown",
      );
  });

  it("answers the owner everything", () => {
    for (const asked of everything) expect(ruling(asked, theOwner), asked._tag).toBe("Answer");
  });

  it("names a picture only by a hash, whole and written as the server writes it", () => {
    const hash = `sha256-${"0a".repeat(32)}`;
    expect(routeOf("GET", `/pictures/${hash}`)).toEqual(Asked.ReadPicture({ hash }));
    expect(routeOf("GET", `/pictures/${hash}/`)).toEqual(Asked.ReadPicture({ hash }));
    const nothing = [
      ["GET", "/pictures"],
      ["GET", `/pictures/${hash}/large`],
      ["GET", `/pictures/${hash.toUpperCase()}`],
      ["GET", `/pictures/${hash.slice(0, -1)}`],
      ["GET", `/pictures/${hash}0`],
      ["GET", `/pictures/${"0a".repeat(32)}`],
      // Nothing that would name another thing in the bucket.
      ["GET", "/pictures/..%2Fsha256-aa"],
      ["GET", `/pictures/${hash}%2F..`],
      ["HEAD", `/pictures/${hash}`],
      ["PUT", `/pictures/${hash}`],
      ["DELETE", `/pictures/${hash}`],
    ] as const;
    for (const [method, path] of nothing)
      expect(routeOf(method, path), `${method} ${path}`).toEqual(Asked.Nothing());
  });

  it("lets a listener read the library, and nothing else", () => {
    const theirs = [
      "Preflight",
      "Server",
      "ListTracks",
      "ListFacets",
      "ListAlbums",
      "ListArtists",
      "ReadTrack",
      "TrackAudio",
      "ReadPicture",
      "Nothing",
    ];
    for (const asked of everything)
      expect(ruling(asked, ada), asked._tag).toBe(
        theirs.includes(asked._tag) ? "Answer" : "NotTheirs",
      );
  });

  it("keeps everything that changes the library or its keys for the owner", () => {
    const owners = everything.filter((asked) => needs(asked) === "Owner").map((a) => a._tag);
    expect(owners).toEqual([
      "StoreTrack",
      "RetagTrack",
      "GivePicture",
      "WithdrawPicture",
      "RemoveTrack",
      "IssueKey",
      "ListKeys",
      "RevokeKey",
    ]);
  });

  it("never answers a path's request for nobody", () =>
    fc.assert(
      fc.property(fc.constantFrom(...methods), fc.webPath(), (method, path) => {
        expect(ruling(routeOf(method, path), nobody)).toBe("Unknown");
      }),
    ));
});

describe("the key a request carries", () => {
  it("reads a bearer key, and nothing else", () => {
    expect(bearer("Bearer mleko_abc")).toEqual(Option.some("mleko_abc"));
    expect(bearer("bearer mleko_abc")).toEqual(Option.some("mleko_abc"));
    expect(bearer(undefined)).toEqual(Option.none());
    expect(bearer("")).toEqual(Option.none());
    expect(bearer("Bearer ")).toEqual(Option.none());
    expect(bearer("Bearer a b")).toEqual(Option.none());
    expect(bearer("Basic bGlzdGVuZXI6eA==")).toEqual(Option.none());
    expect(bearer("mleko_abc")).toEqual(Option.none());
  });

  it.effect("makes a key that is long, marked and never the same twice", () =>
    Effect.gen(function* () {
      const [one, other] = [yield* newKey, yield* newKey];
      expect(one).toMatch(/^mleko_[0-9a-f]{64}$/);
      expect(one.startsWith(keyPrefix)).toBe(true);
      expect(one.length).toBeGreaterThanOrEqual(ownerKeyLength);
      expect(other).not.toBe(one);
      expect(bearer(`Bearer ${one}`)).toEqual(Option.some(one));
    }),
  );

  it.effect("gives a key the id its SHA-256 is, which is not the key", () =>
    Effect.gen(function* () {
      // The digest of "abc", from FIPS 180-2.
      expect(yield* keyIdOf("abc")).toBe(
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
      );
      const key = yield* newKey;
      expect(yield* keyIdOf(key)).toBe(yield* keyIdOf(key));
      expect(yield* keyIdOf(key)).not.toContain(key.slice(keyPrefix.length));
    }),
  );
});

describe("who a key makes its sender", () => {
  const at = "2026-12-13T09:00:00.000Z";
  const held = (revoked?: string) => ({
    listener: ListenerId.make("ada"),
    issued: at,
    ...(revoked === undefined ? {} : { revoked }),
  });
  const ring: Ring = { keys: { live: held(), dead: held(at) } };

  it("is the owner for the owner's key, a listener for a live key, and nobody otherwise", () => {
    expect(actorFor("own", "own", ring)).toEqual(theOwner);
    expect(actorFor("live", "own", ring)).toEqual(ada);
    expect(actorFor("dead", "own", ring)).toEqual(nobody);
    expect(actorFor("other", "own", ring)).toEqual(nobody);
    expect(actorFor("", "own", ring)).toEqual(nobody);
  });

  it("makes nobody the owner where the server has no owner's key", () => {
    expect(actorFor("", "", ring)).toEqual(nobody);
    expect(actorFor("live", "", ring)).toEqual(ada);
  });

  it("is not fooled by a key named as something every object has", () => {
    expect(actorFor("constructor", "own", ring)).toEqual(nobody);
    expect(actorFor("__proto__", "own", ring)).toEqual(nobody);
    expect(actorFor("toString", "own", { keys: {} })).toEqual(nobody);
  });

  it("makes nobody of a key that is neither the owner's nor on the ring", () =>
    fc.assert(
      fc.property(fc.string(), fc.string({ minLength: 1 }), (sent, ownerId) => {
        fc.pre(sent !== ownerId && sent !== "live");
        expect(actorFor(sent, ownerId, ring)).toEqual(nobody);
      }),
    ));
});
