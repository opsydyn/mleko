import { Array as Arr, Match, Option } from "effect";
import {
  normalsInForce,
  patchStep,
  PatchHold,
  type PatchCable,
  type PatchMove,
  type PatchNormal,
  type PortInfo,
} from "@opsydyn/effect-knobs";

// The Rack view's picture graph, as plain data: which ports there are, what each input
// takes by default, and, for a patch, what each screen shows and which Milks must run.
// The renderer pulls from the screens, so a Milk no screen reaches is left asleep.

export const milks = ["A", "B", "C"] as const;
export type Milk = (typeof milks)[number];
export const screens = ["Main", "Monitor 1", "Monitor 2"] as const;
export type Screen = (typeof screens)[number];

const milkIn = (milk: Milk) => `milk-${milk.toLowerCase()}-in`;
const milkOut = (milk: Milk) => `milk-${milk.toLowerCase()}-out`;
const screenIn: Readonly<Record<Screen, string>> = {
  Main: "main-in",
  "Monitor 1": "monitor-1-in",
  "Monitor 2": "monitor-2-in",
};
const mixIn = { A: "mix-a-in", B: "mix-b-in" } as const;
const mixOut = "mix-out";
const mixFade = "mix-fade-in";
const trackOut = "track-out";
const beatOut = "beat-out";
const lineOut = "line-out";

export const rackPorts: ReadonlyArray<PortInfo> = [
  { id: trackOut, label: "Track out", direction: "Out", kind: "Audio" },
  { id: lineOut, label: "Line in out", direction: "Out", kind: "Audio" },
  ...milks.flatMap((milk): ReadonlyArray<PortInfo> => [
    { id: milkIn(milk), label: `Milk ${milk} audio in`, direction: "In", kind: "Audio" },
    { id: milkOut(milk), label: `Milk ${milk} picture out`, direction: "Out", kind: "Picture" },
  ]),
  { id: mixIn.A, label: "Mix A in", direction: "In", kind: "Picture" },
  { id: mixIn.B, label: "Mix B in", direction: "In", kind: "Picture" },
  { id: mixOut, label: "Mix out", direction: "Out", kind: "Picture" },
  { id: beatOut, label: "Beat out", direction: "Out", kind: "Control" },
  { id: mixFade, label: "Mix fade in", direction: "In", kind: "Control" },
  ...screens.map((screen): PortInfo => ({
    id: screenIn[screen],
    label: `${screen} in`,
    direction: "In",
    kind: "Picture",
  })),
];

/**
 * The defaults, so a new rack plays with no cable touched. The Mix's fade input has none:
 * with nothing in it, the fader alone decides the Mix: the track into every Milk, Milks
 * A and B into the Mix, the Mix on Main, and Milks A and C on the monitors. A Milk hears
 * the track unless the Line in is patched into it.
 */
export const rackNormals: ReadonlyArray<PatchNormal> = [
  ...milks.map((milk) => ({ from: trackOut, to: milkIn(milk) })),
  { from: milkOut("A"), to: mixIn.A },
  { from: milkOut("B"), to: mixIn.B },
  { from: mixOut, to: screenIn.Main },
  { from: milkOut("A"), to: screenIn["Monitor 1"] },
  { from: milkOut("C"), to: screenIn["Monitor 2"] },
];

/** What a screen shows: one Milk, the Mix of what reaches its two inputs, or nothing. */
export type Picture =
  | { readonly _tag: "Milk"; readonly milk: Milk }
  | { readonly _tag: "Mix"; readonly a: Option.Option<Milk>; readonly b: Option.Option<Milk> }
  | { readonly _tag: "Nothing" };

/**
 * What moves the Mix's fade, beside its fader: the Beat, the Track's level, or nothing.
 * The library lets audio into a control input, as hardware does, so the Track may.
 */
type FadeSource = "Nothing" | "Beat" | "Track";

const fadeFrom = (port: string): FadeSource =>
  Match.value(port).pipe(
    Match.when(beatOut, (): FadeSource => "Beat"),
    Match.when(trackOut, (): FadeSource => "Track"),
    Match.orElse((): FadeSource => "Nothing"),
  );

/** What a Milk hears: the track, the line input, or silence. */
export type Hearing = "Track" | "Line" | "Nothing";
const hearingFrom = (port: string): Hearing =>
  Match.value(port).pipe(
    Match.when(trackOut, (): Hearing => "Track"),
    Match.when(lineOut, (): Hearing => "Line"),
    Match.orElse((): Hearing => "Nothing"),
  );

interface RackGraph {
  readonly screens: Readonly<Record<Screen, Picture>>;
  readonly hears: Readonly<Record<Milk, Hearing>>;
  readonly fade: FadeSource;
  /** The Milks a screen reaches, each once, in A, B, C order. The rest sleep. */
  readonly awake: ReadonlyArray<Milk>;
  /** The Milks Main reaches: in Disco, only these draw. */
  readonly onMain: ReadonlyArray<Milk>;
}

const milkAt = (port: string) => Arr.findFirst(milks, (milk) => milkOut(milk) === port);

/**
 * What reaches a graph that has these cables: each input's cable, or its default. With a
 * module out of the rack, give only the defaults between modules that are in it.
 */
export const rackGraph = (
  cables: ReadonlyArray<PatchCable>,
  normals: ReadonlyArray<PatchNormal> = rackNormals,
): RackGraph => {
  const wired = [...cables, ...normalsInForce(normals, cables)];
  const source = (input: string) =>
    Arr.findFirst(wired, (cable) => cable.to === input).pipe(Option.map((cable) => cable.from));
  // A Mix input takes only a Milk: the Mix's own picture is refused by rackStep.
  const milkInto = (input: string) => Option.flatMap(source(input), milkAt);
  const pictureFrom = (output: string): Picture =>
    Match.value(output).pipe(
      Match.when(mixOut, (): Picture => ({
        _tag: "Mix",
        a: milkInto(mixIn.A),
        b: milkInto(mixIn.B),
      })),
      Match.orElse((port) =>
        Option.match(milkAt(port), {
          onNone: (): Picture => ({ _tag: "Nothing" }),
          onSome: (milk): Picture => ({ _tag: "Milk", milk }),
        }),
      ),
    );
  const show = (screen: Screen) =>
    Option.match(source(screenIn[screen]), {
      onNone: (): Picture => ({ _tag: "Nothing" }),
      onSome: pictureFrom,
    });
  const shown: Record<Screen, Picture> = {
    Main: show("Main"),
    "Monitor 1": show("Monitor 1"),
    "Monitor 2": show("Monitor 2"),
  };
  const reached = (picture: Picture): ReadonlyArray<Milk> =>
    Match.value(picture).pipe(
      Match.tag("Milk", ({ milk }) => [milk]),
      Match.tag("Mix", ({ a, b }) => [...Option.toArray(a), ...Option.toArray(b)]),
      Match.tag("Nothing", () => []),
      Match.exhaustive,
    );
  const seen = new Set(screens.flatMap((screen) => reached(shown[screen])));
  const onMain = new Set(reached(shown.Main));
  const fade = source(mixFade).pipe(
    Option.map(fadeFrom),
    Option.getOrElse((): FadeSource => "Nothing"),
  );
  const hear = (milk: Milk) =>
    source(milkIn(milk)).pipe(
      Option.map(hearingFrom),
      Option.getOrElse((): Hearing => "Nothing"),
    );
  return {
    screens: shown,
    hears: { A: hear("A"), B: hear("B"), C: hear("C") },
    fade,
    awake: milks.filter((milk) => seen.has(milk)),
    onMain: milks.filter((milk) => onMain.has(milk)),
  };
};

const loops = (cable: PatchCable) =>
  cable.from === mixOut && (cable.to === mixIn.A || cable.to === mixIn.B);
// The Milk a cable from the Beat would go into: a Milk listens to sound, not to a beat.
const beatIntoMilk = (cable: PatchCable) =>
  cable.from === beatOut
    ? Arr.findFirst(milks, (milk) => milkIn(milk) === cable.to)
    : Option.none();
// The line input is for a Milk to hear; the Mix's fade follows the Beat or the track.
const lineIntoFade = (cable: PatchCable) => cable.from === lineOut && cable.to === mixFade;
const another = { Out: "another input", In: "another output" } as const;

/**
 * The patch rules for the rack: the library's, but the Mix cannot take its own picture, a
 * Milk cannot take the Beat, and the Mix's fade cannot take the line input. Such a cable is refused, and stays in hand, as a cable of the
 * wrong kind is.
 */
export const rackStep = (
  hold: PatchHold,
  move: PatchMove,
  cables: ReadonlyArray<PatchCable>,
  normals: ReadonlyArray<PatchNormal> = rackNormals,
  ports: ReadonlyArray<PortInfo> = rackPorts,
) => {
  const outcome = patchStep(hold, move, ports, cables, normals);
  // Only a held end can be joined to anything, so the hold always names a port here.
  const wanted = PatchHold.$match(hold, {
    Idle: () => Option.none<PortInfo>(),
    Holding: ({ end }) => Arr.findFirst(rackPorts, (port) => port.id === end),
  }).pipe(
    Option.match({ onNone: () => "another port", onSome: (port) => another[port.direction] }),
  );
  const patched = outcome.events.filter((event) => event._tag === "Patched");
  const refused = (say: string) => ({
    hold,
    events: [],
    say: `${say} Choose ${wanted}, or press Escape.`,
  });
  const looped = Option.liftPredicate("Mix cannot take its own picture.", () =>
    patched.some(loops),
  );
  const intoMilk = Arr.head(patched.flatMap((cable) => Option.toArray(beatIntoMilk(cable))));
  const fadeLine = Option.liftPredicate("The Mix's fade follows the Beat or the Track.", () =>
    patched.some(lineIntoFade),
  );
  const reason = Option.orElse(looped, () =>
    Option.orElse(
      Option.map(intoMilk, (milk) => `Milk ${milk} listens to sound, not to a beat.`),
      () => fadeLine,
    ),
  );
  return Option.match(reason, { onNone: () => outcome, onSome: refused });
};
