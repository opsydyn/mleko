import { Option, Schema } from "effect";
import { expect, it } from "vitest";

import { ServerId } from "./server-id.ts";

const read = Schema.decodeUnknownOption(ServerId);

it("takes an id of the form the migration makes", () => {
  expect(Option.isSome(read("srv-0123456789abcdef0123456789abcdef"))).toBe(true);
});

it("refuses any other, so a database with another server's leftovers is not taken for this one", () => {
  for (const other of [
    "spike",
    "srv-",
    "srv-0123456789ABCDEF0123456789ABCDEF",
    "srv-0123456789abcdef0123456789abcde",
    "srv-0123456789abcdef0123456789abcdef0",
    " srv-0123456789abcdef0123456789abcdef",
    undefined,
  ])
    expect(Option.isNone(read(other))).toBe(true);
});
