import { expect, it } from "@effect/vitest";
import { Boolean as Bool } from "effect";
import fc from "fast-check";

import { genreFamilies, genreFamily, genrePlates, type GenreFamily } from "./genre.ts";

// A genre as a tag names it, and the family whose face is drawn for it.
const named: ReadonlyArray<readonly [string, GenreFamily]> = [
  // One plain name for each family.
  ["Techno", "Electronic"],
  ["Deep House", "Electronic"],
  ["Jungle", "Bass"],
  ["Ambient", "Ambient"],
  ["Rap", "HipHop"],
  ["Funk", "Soul"],
  ["Classic Rock", "Rock"],
  ["Heavy Metal", "Metal"],
  ["Pop", "Pop"],
  ["Blues", "Jazz"],
  ["Opera", "Classical"],
  ["Country", "Folk"],
  ["Ska", "Reggae"],
  ["Salsa", "Latin"],
  ["Audiobook", "Spoken"],
  // Names a single word would send the wrong way.
  ["Trip-Hop", "Ambient"],
  ["Hip-Hop", "HipHop"],
  ["Dubstep", "Bass"],
  ["Dub", "Reggae"],
  ["Rhythm and Blues", "Soul"],
  ["R&B", "Soul"],
  ["R'n'B", "Soul"],
  ["Acid", "Electronic"],
  ["Acid Jazz", "Jazz"],
  ["Acid Punk", "Rock"],
  ["Jazz+Funk", "Jazz"],
  ["Synthpop", "Pop"],
  ["Dance Pop", "Pop"],
  ["Dance", "Electronic"],
  ["Dance Hall", "Reggae"],
  ["Folk-Rock", "Folk"],
  ["Southern Rock", "Folk"],
  ["Garage", "Bass"],
  ["Garage Rock", "Rock"],
  ["Space", "Ambient"],
  ["Space Rock", "Rock"],
  ["Symphony", "Classical"],
  ["Symphonic Rock", "Rock"],
  ["Hardcore", "Metal"],
  ["Hardcore Techno", "Electronic"],
  ["Industrial", "Metal"],
  ["Drum & Bass", "Bass"],
  ["Drum'n'Bass", "Bass"],
  ["G-Funk", "HipHop"],
  ["Afro-Punk", "Rock"],
  ["Afrobeat", "Latin"],
  ["Power Ballad", "Pop"],
  // Spellings the standard list itself uses.
  ["AlternRock", "Rock"],
  ["Psychadelic", "Rock"],
  ["Bebob", "Jazz"],
  ["A capella", "Classical"],
  ["JPop", "Pop"],
  ["Bossa Nóva", "Latin"],
  // Genres with no family of their own.
  ["Other", "Unknown"],
  ["Soundtrack", "Unknown"],
  ["Game", "Unknown"],
  ["", "Unknown"],
];

it.each(named)("draws %s as %s", (name, family) => {
  expect(genreFamily(name)).toBe(family);
});

it("draws a track with no genre as Unknown", () => {
  expect(genreFamily(undefined)).toBe("Unknown");
});

it("matches whole words only, so a word inside another is not a genre", () => {
  // "pop" is in "popular", "rap" in "trapped", "dub" in "dubious".
  expect(genreFamily("Popular Dubious Trapped")).toBe("Unknown");
});

it("gives a family for any string at all", () => {
  fc.assert(
    fc.property(fc.string({ unit: "grapheme" }), (name) => {
      expect(genreFamilies).toContain(genreFamily(name));
    }),
  );
});

// Ways of writing one name that a tag might use: its case, and what stands between words.
const respelled = fc
  .tuple(fc.constantFrom(...named), fc.constantFrom("-", "_", "  ", " / ", "."), fc.boolean())
  .filter(([[name]]) => /^[A-Za-z ]+$/.test(name))
  .map(([[name, family], gap, upper]) => {
    const joined = ` ${name.split(" ").join(gap)}.`;
    const spelled = Bool.match(upper, {
      onTrue: () => joined.toUpperCase(),
      onFalse: () => joined.toLowerCase(),
    });
    return [spelled, family] as const;
  });

it("reads a name the same whatever its case and punctuation", () => {
  fc.assert(
    fc.property(respelled, ([name, family]) => {
      expect(genreFamily(name)).toBe(family);
    }),
  );
});

// WCAG 2 relative luminance and contrast, for colours written #rrggbb.
const channel = (hex: string, at: number) => {
  const value = parseInt(hex.slice(at, at + 2), 16) / 255;
  return Bool.match(value <= 0.04045, {
    onTrue: () => value / 12.92,
    onFalse: () => ((value + 0.055) / 1.055) ** 2.4,
  });
};
const luminance = (hex: string) =>
  0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
const contrast = (a: string, b: string) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light! + 0.05) / (dark! + 0.05);
};

it("measures contrast as WCAG does", () => {
  expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
  expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
});

it.each(genreFamilies)("prints %s's name at 7:1 or better on its plate", (family) => {
  const { plate, ink } = genrePlates[family];
  expect(plate).toMatch(/^#[0-9a-f]{6}$/);
  expect(ink).toMatch(/^#[0-9a-f]{6}$/);
  expect(contrast(plate, ink)).toBeGreaterThanOrEqual(7);
});
