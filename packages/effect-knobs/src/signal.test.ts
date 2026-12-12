import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { PatchList } from "./patch-list.ts";
import { Port } from "./port.ts";
import { joinable, kindNamed, signalColours, SignalKind } from "./signal.ts";

// What a port carries, what it may be joined to, and the colour of a cable that carries it.

const kinds = SignalKind.literals;

it("joins voltages to voltages and pictures to pictures, and nothing across", () => {
  const table = kinds.flatMap((one) =>
    kinds.map((other) => `${one}-${other}:${joinable(one, other)}`),
  );
  expect(table).toEqual([
    "Audio-Audio:true",
    "Audio-Control:true",
    "Audio-Picture:false",
    "Control-Audio:true",
    "Control-Control:true",
    "Control-Picture:false",
    "Picture-Audio:false",
    "Picture-Control:false",
    "Picture-Picture:true",
  ]);
});

it("gives each kind a cable colour of its own, audio in the plain black it had", () => {
  expect(new Set(kinds.map((kind) => signalColours[kind])).size).toBe(kinds.length);
  expect(signalColours.Audio).toBe("#1d1e21");
});

it("reads a port's kind from its attribute, and takes anything else as audio", () => {
  expect(kindNamed("Picture")).toBe("Picture");
  expect(kindNamed("Control")).toBe("Control");
  expect(kindNamed(undefined)).toBe("Audio");
  expect(kindNamed("picture")).toBe("Audio");
});

it.effect("colours a patch list row with no colour of its own by its output's kind", () =>
  Effect.gen(function* () {
    const ports = [
      { id: "milk", label: "Milk out", kind: "Picture" as const },
      { id: "screen", label: "Screen in", kind: "Picture" as const },
      { id: "env", label: "Envelope out", kind: "Control" as const },
      { id: "osc", label: "Oscillator out" },
      { id: "filter", label: "Filter in" },
    ];
    const s = yield* HtmlScene.make(PatchList, {
      cables: [
        { from: "milk", to: "screen" },
        { from: "env", to: "filter" },
        { from: "osc", to: "filter", colour: "#c8442e" },
      ],
      ports,
    });
    for (const colour of [signalColours.Picture, signalColours.Control, "#c8442e"]) {
      s.expect(Locator.and(Locator.tag("span"), Locator.attr("data-colour", colour))).toHaveCount(
        1,
      );
    }
  }),
);

it.effect("seats plugs in the colour of the port's kind when given none", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Port, {
      id: "screen",
      label: "Screen in",
      direction: "In",
      kind: "Picture",
      joined: ["Milk out"],
    });
    const plug = s.query(Locator.attr("data-plug"));
    expect(plug?.attrs?.["style"] ?? "").toContain(signalColours.Picture);
  }),
);
