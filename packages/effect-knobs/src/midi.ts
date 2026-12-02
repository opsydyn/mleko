import { Mount, UiSchema } from "effect/ui";
import { Boolean as Bool, Effect, Match, Option, Queue, Schema, Stream } from "effect";

import { attempt, given } from "./decide.ts";
import { clockHeard, clockQuiet, clockSilence, emptyClock } from "./midi-clock.ts";
import { listening } from "./press.ts";

// MIDI for the controls: a hardware controller's knobs and faders moving the ones on
// screen, and the screen's values going back out to the controller's lights. The core
// is pure: bytes are read into messages, a router learns which controller moves which
// control, and soft takeover keeps a control still until the hardware has come to
// where the screen is. Only the port at the bottom touches the browser.

export type MidiMessage =
  | {
      readonly _tag: "ControlChange";
      readonly channel: number;
      readonly controller: number;
      readonly value: number;
    }
  | {
      readonly _tag: "NoteOn";
      readonly channel: number;
      readonly note: number;
      readonly velocity: number;
    }
  | { readonly _tag: "NoteOff"; readonly channel: number; readonly note: number }
  // Another machine keeping time: 24 clocks to the beat, and its transport.
  | { readonly _tag: "Clock" }
  | { readonly _tag: "Start" }
  | { readonly _tag: "Continue" }
  | { readonly _tag: "Stop" }
  // Pitch bend, system messages and anything cut short: read, and set aside.
  | { readonly _tag: "Other" };

const other: MidiMessage = { _tag: "Other" };
// A data byte is seven bits: its top bit is clear.
const dataByte = (bytes: ArrayLike<number>, at: number) =>
  Option.filter(Option.fromUndefinedOr(bytes[at]), (byte) => byte >= 0 && byte < 128);
// A note on at no velocity is how many controllers say note off.
const struck = (channel: number, note: number, velocity: number): MidiMessage =>
  Match.value(velocity).pipe(
    Match.when(0, (): MidiMessage => ({ _tag: "NoteOff", channel, note })),
    Match.orElse((): MidiMessage => ({ _tag: "NoteOn", channel, note, velocity })),
  );
const voiced = (kind: number, channel: number, first: number, second: number): MidiMessage =>
  Match.value(kind).pipe(
    Match.when(0xb, (): MidiMessage => ({
      _tag: "ControlChange",
      channel,
      controller: first,
      value: second,
    })),
    Match.when(0x9, () => struck(channel, first, second)),
    Match.when(0x8, (): MidiMessage => ({ _tag: "NoteOff", channel, note: first })),
    Match.orElse(() => other),
  );

const voice = (bytes: ArrayLike<number>, status: number): MidiMessage =>
  Option.match(Option.all([dataByte(bytes, 1), dataByte(bytes, 2)]), {
    onNone: () => other,
    onSome: ([first, second]) => voiced(status >> 4, status & 0xf, first, second),
  });
// Realtime messages are a status byte alone, from 0xf8 up.
const realtime = 0xf8;
/**
 * The message in `bytes`, as a controller sends it: a status byte and two of data, or
 * for clock and transport the status byte alone.
 */
export const parse = (bytes: ArrayLike<number>): MidiMessage => {
  const status = bytes[0] ?? 0;
  return Match.value(status).pipe(
    Match.when(0xf8, (): MidiMessage => ({ _tag: "Clock" })),
    Match.when(0xfa, (): MidiMessage => ({ _tag: "Start" })),
    Match.when(0xfb, (): MidiMessage => ({ _tag: "Continue" })),
    Match.when(0xfc, (): MidiMessage => ({ _tag: "Stop" })),
    Match.orElse(() => voice(bytes, status)),
  );
};

/** The bytes that say `message`, or none for one this library does not write. */
export const encode = (message: MidiMessage): ReadonlyArray<number> =>
  Match.value(message).pipe(
    Match.tag("ControlChange", ({ channel, controller, value }) => [
      0xb0 | channel,
      controller,
      value,
    ]),
    Match.tag("NoteOn", ({ channel, note, velocity }) => [0x90 | channel, note, velocity]),
    Match.tag("NoteOff", ({ channel, note }) => [0x80 | channel, note, 0]),
    Match.tag("Clock", () => [0xf8]),
    Match.tag("Start", () => [0xfa]),
    Match.tag("Continue", () => [0xfb]),
    Match.tag("Stop", () => [0xfc]),
    Match.tag("Other", () => []),
    Match.exhaustive,
  );

// A source is one physical control on the hardware and the way it speaks: a knob or
// fader's controller number ("cc"), a button that sends a controller number ("button"),
// or a pad's note ("note"), each on a channel.
type SourceKind = "cc" | "button" | "note";
const sourceOf = (kind: SourceKind, channel: number, number: number) =>
  `${kind}:${channel}:${number}`;
const partsOf = (source: string) => {
  const [kind, channel, number] = source.split(":");
  return { kind: kind ?? "cc", channel: Number(channel ?? 0), number: Number(number ?? 0) };
};
/** A source as a controller's manual would print it, with channels counted from one. */
export const describeSource = (source: string) => {
  const { kind, channel, number } = partsOf(source);
  return Match.value(kind).pipe(
    Match.when("note", () => `Note ${number} · ch ${channel + 1}`),
    Match.when("button", () => `CC ${number} · ch ${channel + 1} · button`),
    Match.orElse(() => `CC ${number} · ch ${channel + 1}`),
  );
};
// A controller number is one physical control, whether it was taught as a knob or as a
// button, so teaching it one way forgets the other.
const twinsOf = (source: string) => {
  const { kind, channel, number } = partsOf(source);
  return Match.value(kind).pipe(
    Match.when("note", () => [source]),
    Match.orElse(() => [sourceOf("cc", channel, number), sourceOf("button", channel, number)]),
  );
};

/** Where a piece of hardware was last, and whether it has caught the control it moves. */
const Hand = Schema.Struct({ last: Schema.Number, caught: Schema.Boolean });
type Hand = (typeof Hand)["Type"];
/**
 * Which controller moves which control. `armed` is the control waiting to be taught,
 * and `armedAs` says what it is: something that travels, taught by a knob or fader, or
 * something pressed, taught by a pad or button. `bindings` goes from a source to a
 * control's name, and `hands` from a source to where its hardware is.
 */
const armings = ["Travel", "Press"] as const;
export type Arming = (typeof armings)[number];
export const Router = Schema.Struct({
  armed: Schema.UndefinedOr(Schema.String),
  armedAs: Schema.Literals(armings),
  bindings: Schema.Record(Schema.String, Schema.String),
  hands: Schema.Record(Schema.String, Hand),
});
export type Router = (typeof Router)["Type"];
export const emptyRouter: Router = {
  armed: undefined,
  armedAs: "Travel",
  bindings: {},
  hands: {},
};

/**
 * `router`, waiting to bind `name` to the next controller that moves, or, for a
 * `"Press"`, to the next pad or button that is pressed.
 */
export const arm = (router: Router, name: string, as: Arming = "Travel"): Router => ({
  ...router,
  armed: name,
  armedAs: as,
});
/** `router`, no longer waiting to be taught anything. */
export const disarm = (router: Router): Router => ({
  ...router,
  armed: undefined,
  armedAs: "Travel",
});
/** The source bound to `name`, if one is. */
export const boundTo = (router: Router, name: string): string | undefined =>
  Object.entries(router.bindings).find(([, bound]) => bound === name)?.[0];

const without = <A>(record: Readonly<Record<string, A>>, sources: ReadonlyArray<string>) =>
  Object.fromEntries(Object.entries(record).filter(([source]) => !sources.includes(source)));
// Every source that moves `name`, and `also` as well.
const sourcesOf = (router: Router, name: string, also: ReadonlyArray<string> = []) => [
  ...Object.entries(router.bindings)
    .filter(([, bound]) => bound === name)
    .map(([source]) => source),
  ...also,
];
/** `router` with nothing bound to `name`. */
export const unbind = (router: Router, name: string): Router => {
  const gone = sourcesOf(router, name);
  return {
    ...router,
    bindings: without(router.bindings, gone),
    hands: without(router.hands, gone),
  };
};

/** How near the hardware must come to a control's value on screen to catch it. */
export const pickupTolerance = 2 / 127;

export type Outcome =
  | { readonly _tag: "Ignored" }
  // The armed control now answers to this source.
  | { readonly _tag: "Learned"; readonly name: string; readonly source: string }
  // Bound, but the hardware has not yet come to where the control is on screen.
  | { readonly _tag: "Waiting"; readonly name: string }
  | { readonly _tag: "Moved"; readonly name: string; readonly position: number }
  // A pad or button went down, `velocity` hard from 0 to 1, or came back up.
  | { readonly _tag: "Pressed"; readonly name: string; readonly velocity: number }
  | { readonly _tag: "Lifted"; readonly name: string };
export interface Routed {
  readonly router: Router;
  readonly outcome: Outcome;
}
const ignored = (router: Router): Routed => ({ router, outcome: { _tag: "Ignored" } });

// One controller answers to one control, and one control to one controller, so
// whatever either was bound to before is dropped.
const learned = (router: Router, source: string, name: string, position: number): Routed => {
  const gone = sourcesOf(router, name, twinsOf(source));
  return {
    router: {
      armed: undefined,
      armedAs: "Travel",
      bindings: { ...without(router.bindings, gone), [source]: name },
      // Not yet caught: learning a control does not move it.
      hands: { ...without(router.hands, gone), [source]: { last: position, caught: false } },
    },
    outcome: { _tag: "Learned", name, source },
  };
};
// Soft takeover. The hardware has the control once it comes within the tolerance of
// the screen's value, or passes it between one message and the next.
const followed = (
  router: Router,
  source: string,
  name: string,
  position: number,
  screen: number,
): Routed => {
  const hand = router.hands[source] ?? { last: position, caught: false };
  const near = Math.abs(position - screen) <= pickupTolerance;
  const crossed = (hand.last - screen) * (position - screen) < 0;
  const caught = hand.caught || near || crossed;
  return {
    router: { ...router, hands: { ...router.hands, [source]: { last: position, caught } } },
    outcome: Bool.match(caught, {
      onTrue: (): Outcome => ({ _tag: "Moved", name, position }),
      onFalse: (): Outcome => ({ _tag: "Waiting", name }),
    }),
  };
};
const bound = (
  router: Router,
  source: string,
  position: number,
  screen: (name: string) => number | undefined,
): Routed =>
  Option.match(Option.fromUndefinedOr(router.bindings[source]), {
    onNone: () => ignored(router),
    // A control with no value on screen is wherever the hardware says it is.
    onSome: (name) => followed(router, source, name, position, screen(name) ?? position),
  });
const turned = (
  router: Router,
  source: string,
  position: number,
  screen: (name: string) => number | undefined,
): Routed =>
  Option.match(Option.fromUndefinedOr(router.armed), {
    onSome: (name) => learned(router, source, name, position),
    onNone: () => bound(router, source, position, screen),
  });

// A press has no travel to catch, so it keeps no hand.
const learnedPress = (router: Router, source: string, name: string): Routed => {
  const gone = sourcesOf(router, name, twinsOf(source));
  return {
    router: {
      armed: undefined,
      armedAs: "Travel",
      bindings: { ...without(router.bindings, gone), [source]: name },
      hands: without(router.hands, gone),
    },
    outcome: { _tag: "Learned", name, source },
  };
};
const pressed = (router: Router, source: string, velocity: number): Routed =>
  Option.match(Option.fromUndefinedOr(router.bindings[source]), {
    onNone: () => ignored(router),
    onSome: (name) => ({ router, outcome: { _tag: "Pressed", name, velocity } }),
  });
const lifted = (router: Router, source: string): Routed =>
  Option.match(Option.fromUndefinedOr(router.bindings[source]), {
    onNone: () => ignored(router),
    onSome: (name) => ({ router, outcome: { _tag: "Lifted", name } }),
  });
// The control waiting to be taught, if it is the kind `as` can teach.
const waiting = (router: Router, as: Arming) =>
  Option.filter(Option.fromUndefinedOr(router.armed), () => router.armedAs === as);
// Something went down: it teaches a waiting pad, or presses the one it is bound to.
const down = (router: Router, source: string, velocity: number): Routed =>
  Option.match(waiting(router, "Press"), {
    onSome: (name) => learnedPress(router, source, name),
    onNone: () => pressed(router, source, velocity),
  });
// A button's controller number: down in the top half of its range, up in the bottom.
// Coming up never teaches anything.
const buttoned = (router: Router, source: string, value: number): Routed =>
  Bool.match(value >= 64, {
    onTrue: () => down(router, source, value / 127),
    onFalse: () => lifted(router, source),
  });
// A controller number is a button if a press is waiting to be taught, or if one was
// taught from it and no knob is waiting; otherwise it is a knob or fader. A note cannot teach a knob.
const controlled = (
  router: Router,
  channel: number,
  controller: number,
  value: number,
  screen: (name: string) => number | undefined,
): Routed => {
  const button = sourceOf("button", channel, controller);
  const taught = button in router.bindings && Option.isNone(waiting(router, "Travel"));
  const asButton = Option.isSome(waiting(router, "Press")) || taught;
  return Bool.match(asButton, {
    onTrue: () => buttoned(router, button, value),
    onFalse: () => turned(router, sourceOf("cc", channel, controller), value / 127, screen),
  });
};
const noted = (router: Router, source: string, velocity: number): Routed =>
  Bool.match(Option.isSome(waiting(router, "Travel")), {
    onTrue: () => ignored(router),
    onFalse: () => down(router, source, velocity / 127),
  });

/**
 * What `message` does. `screen` gives a control's travel on screen, 0 to 1, by name.
 * A `Moved` outcome is the travel to give the control; the caller sets it. `Pressed`
 * and `Lifted` are a pad or button going down and coming up; the caller acts on them.
 */
export const route = (
  router: Router,
  message: MidiMessage,
  screen: (name: string) => number | undefined,
): Routed =>
  Match.value(message).pipe(
    Match.tag("ControlChange", ({ channel, controller, value }) =>
      controlled(router, channel, controller, value, screen),
    ),
    Match.tag("NoteOn", ({ channel, note, velocity }) =>
      noted(router, sourceOf("note", channel, note), velocity),
    ),
    Match.tag("NoteOff", ({ channel, note }) => lifted(router, sourceOf("note", channel, note))),
    Match.orElse(() => ignored(router)),
  );

/**
 * `router` after `name` was moved on screen to `position`. Moved away from where its
 * hardware is, the hardware no longer has it and must come and catch it again.
 */
export const released = (router: Router, name: string, position: number): Router => ({
  ...router,
  hands: Object.fromEntries(
    Object.entries(router.hands).map(([source, hand]) => [
      source,
      {
        last: hand.last,
        caught:
          hand.caught &&
          (router.bindings[source] !== name || Math.abs(position - hand.last) <= pickupTolerance),
      },
    ]),
  ),
});

/** What each bound controller's lights should show, 0 to 127, by source. */
export const lampsFor = (
  router: Router,
  screen: (name: string) => number | undefined,
): Readonly<Record<string, number>> =>
  Object.fromEntries(
    Object.entries(router.bindings).flatMap(([source, name]) =>
      Option.match(Option.fromUndefinedOr(screen(name)), {
        onNone: () => [],
        onSome: (position) => [
          [source, Math.round(Math.min(1, Math.max(0, position)) * 127)] as const,
        ],
      }),
    ),
  );

/** What a MIDI port reports as it goes. */
export const MidiEvent = UiSchema.TaggedEnum({
  // The ports that are there now. Sent again when one is plugged in or pulled out.
  Opened: { inputs: Schema.Array(Schema.String), outputs: Schema.Array(Schema.String) },
  Received: { bytes: Schema.Array(Schema.Number) },
  // A clock another machine is keeping. Its ticks are counted here and told as beats:
  // when the beat's light goes on or off, and when it starts, stops or continues.
  Clocked: {
    bpm: Schema.UndefinedOr(Schema.Number),
    beat: Schema.Number,
    lit: Schema.Boolean,
    running: Schema.Boolean,
  },
  // A running clock stopped arriving without saying stop, as when a cable is pulled.
  Unclocked: {},
  Refused: { reason: Schema.String },
  Unsupported: {},
});
export type MidiEvent = (typeof MidiEvent)["Type"];

const namesOf = (ports: { forEach: (visit: (port: MIDIPort) => void) => void }) => {
  const names: Array<string> = [];
  ports.forEach((port) => names.push(port.name ?? "Unnamed"));
  return names;
};
const openedWith = (access: MIDIAccess) =>
  MidiEvent.Opened({ inputs: namesOf(access.inputs), outputs: namesOf(access.outputs) });
const reasonOf = (cause: unknown) =>
  Match.value(cause).pipe(
    Match.when(Match.instanceOf(Error), (error) => error.message),
    Match.orElse((thing) => String(thing)),
  );

// Every message from every input, and the list of ports again whenever it changes.
const received = (access: MIDIAccess) =>
  Stream.callback<MidiEvent>((queue) =>
    listening(() => {
      const heard = new Set<MIDIInput>();
      let listed = "";
      let clock = emptyClock;
      // Clock, transport and active sensing come many times a second. They are counted
      // here, and only what the count has to tell goes on.
      // When the last clock byte came, by this machine's own time, for noticing silence.
      let lastHeard = 0;
      const keepTime = (data: Uint8Array, at: number) => {
        const heard = clockHeard(clock, parse(data), at);
        clock = heard.clock;
        lastHeard = performance.now();
        return Option.map(Option.fromUndefinedOr(heard.beat), (beat) =>
          Queue.offerUnsafe(queue, MidiEvent.Clocked(beat)),
        );
      };
      const pass = (data: Uint8Array, at: number) =>
        Bool.match((data[0] ?? 0) >= realtime, {
          onTrue: () => keepTime(data, at),
          onFalse: () =>
            Option.some(Queue.offerUnsafe(queue, MidiEvent.Received({ bytes: [...data] }))),
        });
      const hear = (event: Event) =>
        Option.map(Option.fromNullOr((event as MIDIMessageEvent).data), (data) =>
          pass(data, event.timeStamp),
        );
      const attach = (input: MIDIInput) => {
        heard.add(input);
        input.addEventListener("midimessage", hear);
      };
      const announce = (event: MidiEvent, names: string) => {
        listed = names;
        Queue.offerUnsafe(queue, event);
      };
      // Listening to a port opens it, and opening it is itself a change of state, so
      // the list is only reported when the names on it differ.
      const changed = () => {
        access.inputs.forEach((input) =>
          Bool.match(heard.has(input), { onTrue: () => undefined, onFalse: () => attach(input) }),
        );
        const event = openedWith(access);
        const names = JSON.stringify(event);
        Bool.match(names === listed, {
          onTrue: () => undefined,
          onFalse: () => announce(event, names),
        });
      };
      const forget = () => {
        clock = emptyClock;
        Queue.offerUnsafe(queue, MidiEvent.Unclocked());
      };
      const listen = () =>
        Bool.match(clockQuiet(clock, performance.now() - lastHeard), {
          onTrue: forget,
          onFalse: () => undefined,
        });
      const listener = setInterval(listen, clockSilence / 2);
      changed();
      access.addEventListener("statechange", changed);
      return () => {
        clearInterval(listener);
        access.removeEventListener("statechange", changed);
        heard.forEach((input) => input.removeEventListener("midimessage", hear));
      };
    }),
  );

// A light is lit the way its control speaks: a pad's with a note, the rest with a
// controller number. A note on at no velocity puts a pad's light out.
const lampMessage = (source: string, value: number): MidiMessage => {
  const { kind, channel, number } = partsOf(source);
  return Match.value(kind).pipe(
    Match.when("note", (): MidiMessage => ({
      _tag: "NoteOn",
      channel,
      note: number,
      velocity: value,
    })),
    Match.orElse((): MidiMessage => ({
      _tag: "ControlChange",
      channel,
      controller: number,
      value,
    })),
  );
};
// Sends the lights that differ from what was last sent, to every output.
const light = (
  access: MIDIAccess,
  sent: Map<string, number>,
  lamps: Readonly<Record<string, number>>,
) =>
  Object.entries(lamps)
    .filter(([source, value]) => sent.get(source) !== value)
    .forEach(([source, value]) => {
      sent.set(source, value);
      const bytes = encode(lampMessage(source, value));
      // A port that has gone, or will not take the message, is not an error here.
      access.outputs.forEach((output) => attempt(() => output.send(bytes)));
    });
const lit = (access: MIDIAccess, lamps: Stream.Stream<Readonly<Record<string, number>>>) => {
  const sent = new Map<string, number>();
  return lamps.pipe(
    Stream.tap((next) => Effect.sync(() => light(access, sent, next))),
    Stream.drain,
  );
};
const opened = (access: MIDIAccess, lamps: Stream.Stream<Readonly<Record<string, number>>>) =>
  Stream.merge(received(access), lit(access, lamps));
const asked = (
  request: () => Promise<MIDIAccess>,
  lamps: Stream.Stream<Readonly<Record<string, number>>>,
) => {
  const access = Effect.tryPromise({ try: request, catch: reasonOf });
  const events = access.pipe(
    Effect.match({
      onFailure: (reason) => Stream.make<[MidiEvent]>(MidiEvent.Refused({ reason })),
      onSuccess: (granted) => opened(granted, lamps),
    }),
  );
  return Stream.unwrap(events);
};

/**
 * What a MIDI port reports, from asking the browser for it onward. `request` is the
 * browser's own, or nothing where there is none. Each value of `lamps` is sent out as
 * it arrives: what every bound controller's lights should show, as `lampsFor` gives it.
 */
export const midiEvents = (
  request: (() => Promise<MIDIAccess>) | undefined,
  lamps: Stream.Stream<Readonly<Record<string, number>>>,
): Stream.Stream<MidiEvent> =>
  Option.match(Option.fromUndefinedOr(request), {
    onNone: () => Stream.make<[MidiEvent]>(MidiEvent.Unsupported()),
    onSome: (ask) => asked(ask, lamps),
  });

// The browser's way of asking, where it has one.
const browserRequest = () =>
  given(globalThis.navigator?.requestMIDIAccess, () => () => navigator.requestMIDIAccess());

/**
 * The browser's MIDI ports, for as long as the element it is mounted on is there.
 * Mounting it asks for access, which the browser may put to the user.
 */
export const MidiPort = Mount.makeStream(
  "MidiPort",
  { args: { lamps: Schema.Record(Schema.String, Schema.Number) } },
  (_node: HTMLElement, args, changes) =>
    midiEvents(
      browserRequest(),
      Stream.concat(Stream.make(args), changes).pipe(Stream.map(({ lamps }) => lamps)),
    ),
);
