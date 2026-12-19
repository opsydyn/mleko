import { describe, expect, it } from "vitest";
import { keptName, overflowing } from "./kept-tracks";
import { SourceId } from "./music-source";

// The tracks the Player keeps to play again with no network
// (docs/adr/0032-listening-like-a-streaming-service.md, "Slice 2's second half").

const ref = { source: SourceId.make("navidrome:http://music.test"), id: "s1" };

describe("a kept track's name", () => {
  it("is its file's hash where the source gave one, wherever the file is held", () => {
    const track = { ref, title: "Tone", same: { sha256: "abc" }, bytes: 10 };
    expect(keptName(track)).toBe("sha256-abc");
  });
  it("is its source and id where the source gave no hash, but said how big the file is", () => {
    expect(keptName({ ref, title: "Tone", same: {}, bytes: 10 })).toBe(
      "navidrome:http://music.test#s1",
    );
  });
  it("is nothing where the source gave neither, so the track is not kept", () => {
    expect(keptName({ ref, title: "Tone", same: {} })).toBeUndefined();
  });
});

describe("what goes when more is kept than may be", () => {
  const index = {
    newest: { bytes: 40, played: 3 },
    oldest: { bytes: 30, played: 1 },
    middle: { bytes: 50, played: 2 },
  };
  it("lets the least lately played go first, and no more than it must", () => {
    expect(overflowing(index, 120)).toEqual([]);
    expect(overflowing(index, 119)).toEqual(["oldest"]);
    expect(overflowing(index, 90)).toEqual(["oldest"]);
    expect(overflowing(index, 89)).toEqual(["oldest", "middle"]);
  });
  it("lets everything go for a size of nothing", () => {
    expect(overflowing(index, 0)).toEqual(["oldest", "middle", "newest"]);
  });
});
