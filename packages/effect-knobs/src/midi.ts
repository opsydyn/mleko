import { Mount, UiSchema } from "effect/ui";
import { Boolean as Bool, Effect, Match, Option, Queue, Schema, Stream } from "effect";

import { attempt, given } from "./decide.ts";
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
  // Clock, pitch bend, system messages and anything cut short: read, and set aside.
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

/** The message in `bytes`, as a controller sends it: a status byte and two of data. */
export const parse = (bytes: ArrayLike<number>): MidiMessage => {
  const status = bytes[0] ?? 0;
  return Option.match(Option.all([dataByte(bytes, 1), dataByte(bytes, 2)]), {
    onNone: () => other,
    onSome: ([first, second]) => voiced(status >> 4, status & 0xf, first, second),
  });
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
    Match.tag("Other", () => []),
    Match.exhaustive,
  );

// A source is one physical control on the hardware: a controller number on a channel.
const sourceOf = (channel: number, controller: number) => `cc:${channel}:${controller}`;
const partsOf = (source: string) => {
  const [, channel, controller] = source.split(":").map(Number);
  return { channel: channel ?? 0, controller: controller ?? 0 };
};
/** A source as a controller's manual would print it, with channels counted from one. */
export const describeSource = (source: string) => {
  const { channel, controller } = partsOf(source);
  return `CC ${controller} · ch ${channel + 1}`;
};

/** Where a piece of hardware was last, and whether it has caught the control it moves. */
const Hand = Schema.Struct({ last: Schema.Number, caught: Schema.Boolean });
type Hand = (typeof Hand)["Type"];
/**
 * Which controller moves which control. `armed` is the control waiting to be taught;
 * `bindings` goes from a source to a control's name, and `hands` from a source to
 * where its hardware is.
 */
export const Router = Schema.Struct({
  armed: Schema.UndefinedOr(Schema.String),
  bindings: Schema.Record(Schema.String, Schema.String),
  hands: Schema.Record(Schema.String, Hand),
});
export type Router = (typeof Router)["Type"];
export const emptyRouter: Router = { armed: undefined, bindings: {}, hands: {} };

/** `router`, waiting to bind `name` to the next controller that moves. */
export const arm = (router: Router, name: string): Router => ({ ...router, armed: name });
/** `router`, no longer waiting to be taught anything. */
export const disarm = (router: Router): Router => ({ ...router, armed: undefined });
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
  | { readonly _tag: "Moved"; readonly name: string; readonly position: number };
export interface Routed {
  readonly router: Router;
  readonly outcome: Outcome;
}
const ignored = (router: Router): Routed => ({ router, outcome: { _tag: "Ignored" } });

// One controller answers to one control, and one control to one controller, so
// whatever either was bound to before is dropped.
const learned = (router: Router, source: string, name: string, position: number): Routed => {
  const gone = sourcesOf(router, name, [source]);
  return {
    router: {
      armed: undefined,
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

/**
 * What `message` does. `screen` gives a control's travel on screen, 0 to 1, by name.
 * A `Moved` outcome is the travel to give the control; the caller sets it.
 */
export const route = (
  router: Router,
  message: MidiMessage,
  screen: (name: string) => number | undefined,
): Routed =>
  Match.value(message).pipe(
    Match.tag("ControlChange", ({ channel, controller, value }) =>
      turned(router, sourceOf(channel, controller), value / 127, screen),
    ),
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
      const hear = (event: Event) =>
        Option.map(Option.fromNullOr((event as MIDIMessageEvent).data), (data) =>
          Queue.offerUnsafe(queue, MidiEvent.Received({ bytes: [...data] })),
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
      changed();
      access.addEventListener("statechange", changed);
      return () => {
        access.removeEventListener("statechange", changed);
        heard.forEach((input) => input.removeEventListener("midimessage", hear));
      };
    }),
  );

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
      const { channel, controller } = partsOf(source);
      const bytes = encode({ _tag: "ControlChange", channel, controller, value });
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
