import { expect, it } from "vitest";
import fc from "fast-check";

import { Asked, asked, contentRange } from "./range.ts";

it("sends the whole file when no range is asked for", () => {
  expect(asked(undefined, 100)).toEqual(Asked.Whole());
});

it.each([
  ["bytes=0-9", { offset: 0, length: 10 }],
  ["bytes=10-", { offset: 10, length: 90 }],
  ["bytes=-10", { offset: 90, length: 10 }],
  ["bytes=95-200", { offset: 95, length: 5 }],
  ["bytes=-500", { offset: 0, length: 100 }],
  ["bytes=99-99", { offset: 99, length: 1 }],
])("answers %s with that part of 100 bytes", (header, part) => {
  expect(asked(header, 100)).toEqual(Asked.Part(part));
});

it.each(["bytes=100-", "bytes=250-300", "bytes=-0"])("cannot satisfy %s of 100 bytes", (header) => {
  expect(asked(header, 100)).toEqual(Asked.Unsatisfiable());
});

it.each(["bytes=0-1,5-9", "bytes=9-5", "bytes=-", "items=0-9", "bytes=a-b"])(
  "does not act on %s",
  (header) => {
    expect(asked(header, 100)).toEqual(Asked.Whole());
  },
);

it("names a part's first and last byte, and the file's length", () => {
  expect(contentRange({ offset: 10, length: 90 }, 100)).toBe("bytes 10-99/100");
});

it("never answers with a part outside the file", () => {
  fc.assert(
    fc.property(fc.string(), fc.nat(1_000_000), (header, size) => {
      const answer = asked("bytes=" + header, size);
      return (
        answer._tag !== "Part" ||
        (answer.offset >= 0 && answer.length > 0 && answer.offset + answer.length <= size)
      );
    }),
  );
  fc.assert(
    fc.property(fc.nat(2_000_000), fc.nat(2_000_000), fc.nat(1_000_000), (first, last, size) => {
      const answer = asked(`bytes=${first}-${last}`, size);
      return answer._tag !== "Part" || answer.offset + answer.length <= size;
    }),
  );
});
