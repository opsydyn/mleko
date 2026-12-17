import { expect, it } from "@effect/vitest";

import { openSubsonicSourceId } from "./source-opensubsonic";

// A star remembers which library a track is from (docs/adr/0031-a-track-on-any-source.md),
// so a library must be the same source however its address was typed.

it("makes one source of an OpenSubsonic server typed in two ways", () => {
  const typed = [
    "http://navidrome.local:4533",
    "HTTP://Navidrome.Local:4533/",
    " http://navidrome.local:4533// ",
  ].map(openSubsonicSourceId);
  expect(new Set(typed)).toEqual(new Set(["opensubsonic:http://navidrome.local:4533"]));
});

it("keeps a server's path, and its scheme apart, since either can be another server", () => {
  expect(openSubsonicSourceId("https://music.example/navidrome/")).toBe(
    "opensubsonic:https://music.example/navidrome",
  );
  expect(openSubsonicSourceId("http://music.example")).not.toBe(
    openSubsonicSourceId("https://music.example"),
  );
});

it("keeps an address it cannot read as it was given, trimmed", () => {
  expect(openSubsonicSourceId(" not an address ")).toBe("opensubsonic:not an address");
});
