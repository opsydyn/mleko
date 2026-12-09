import { Mount, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Data, Effect, Match, Option, Queue, Schema, Stream } from "effect";

import {
  Arrangement,
  findModule,
  moveModule,
  nudgeModule,
  placeOf,
  unitsFree,
  type Module,
  type Nudge,
  type Place,
  type Rows,
} from "./arrange.ts";
import { rackMoved, swallowClick } from "./cables.ts";
import { Blank } from "./blank.ts";
import { attempt, given, primary } from "./decide.ts";
import { Grip as FingerGrip } from "./grip.ts";
import { forcedFocus, tokens } from "./skin.ts";
import { Rail, railHeight } from "./rail.ts";
import { rackUnit } from "./synth-panel.ts";

// A case of modules in rows, in the common 3U format, that the user can rearrange: by
// pulling a module's title strip, or with its move key. The caller owns the order: the rack
// reports where the user wants a module, as `Moved`, and draws whatever order it is given.
//
// What the hand does is decided by `rackStep`, a plain function over the rows, so every
// gesture can be tested without a page. A mount on the rack feeds it the pointer and keys.

/** A move the user made: the module, and the row and place in it, both from 0. */
export const RackEvent = UiSchema.TaggedEnum({
  Moved: { id: Schema.String, row: Schema.Number, index: Schema.Number },
});
export type RackEvent = typeof RackEvent.Type;

/** Where the hand is: free, pressing a title strip, dragging, lifting by key, or spent. */
export type Grip = Data.TaggedEnum<{
  Idle: {};
  // A press on a title strip that may yet be a click.
  Pending: { readonly id: string; readonly x: number; readonly y: number };
  Dragging: { readonly id: string; readonly origin: Spot };
  Lifted: { readonly id: string; readonly origin: Spot };
  // A drag put back by Escape, waiting for the release that ends it.
  Spent: {};
}>;
export const Grip = Data.taggedEnum<Grip>();

/** What the hand did. Positions are in pixels; `row` and `left` say where in the rack. */
export type Touch = Data.TaggedEnum<{
  Down: { readonly id: string | undefined; readonly x: number; readonly y: number };
  // `left` is where the dragged module's left edge would be, in units along `row`.
  Move: { readonly x: number; readonly y: number; readonly row: number; readonly left: number };
  Up: {};
  Lost: {};
  // A module's move key pressed: by Enter, Space, a click or a screen reader.
  Activate: { readonly id: string };
  Key: { readonly key: string };
  // Focus went somewhere outside the rack.
  Left: {};
}>;
export const Touch = Data.taggedEnum<Touch>();

interface Spot {
  readonly row: number;
  readonly index: number;
}

/** What one touch comes to. `rows` is the rack after it. */
export interface Stepped {
  readonly grip: Grip;
  readonly rows: Rows;
  readonly moved?: RackEvent | undefined;
  readonly said?: string | undefined;
  // A drag ended, so the click the browser sends after it is not a press of the move key.
  readonly ended: boolean;
  // A drag began, and the rack should keep the pointer wherever it goes.
  readonly capture: boolean;
  // The key was the rack's, so the page should not also act on it.
  readonly handled: boolean;
}

// A press that travels less than this is a click: a module is pulled, not nudged, out.
const pull = 6;

const arrows: Readonly<Record<string, Nudge>> = {
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
  ArrowDown: "Down",
};

/**
 * Where in a row a module dragged to `left` units, `width` wide, would drop: before every
 * module whose middle its own middle has not passed. `row` leaves out the module itself.
 */
export const dropIndex = (row: ReadonlyArray<Module>, left: number, width: number) =>
  row.reduce(
    (at, module) => ({
      start: at.start + module.width,
      index: at.index + Number(at.start + module.width / 2 < left + width / 2),
    }),
    { start: 0, index: 0 },
  ).index;

const spotOf = (place: Place): Spot => ({ row: place.row, index: place.index });

const still = (grip: Grip, rows: Rows): Stepped => ({
  grip,
  rows,
  ended: false,
  capture: false,
  handled: false,
});

const instructions = "Arrow keys move it, Enter drops it, Escape puts it back.";

// The rack after a move, or where it was with the reason a move was refused.
const tried = (grip: Grip, rows: Rows, id: string, made: Arrangement, handled: boolean) =>
  Arrangement.$match(made, {
    Moved: ({ rows: next }): Stepped => {
      const at = Option.getOrThrow(findModule(next, id));
      return {
        ...still(grip, next),
        moved: RackEvent.Moved({ id, row: at.row, index: at.index }),
        said: placeOf(next, id),
        handled,
      };
    },
    Refused: ({ reason }): Stepped => ({ ...still(grip, rows), said: reason, handled }),
  });

// Back where it started, from a lift or a drag.
const putBack = (rows: Rows, room: number, id: string, origin: Spot, then: Grip): Stepped => {
  const made = moveModule(rows, room, id, origin.row, origin.index);
  const back = Arrangement.$match(made, { Moved: ({ rows: next }) => next, Refused: () => rows });
  const moved = Option.match(findModule(rows, id), {
    onNone: () => undefined,
    onSome: (at) =>
      Bool.match(at.row === origin.row && at.index === origin.index, {
        onTrue: () => undefined,
        onFalse: () => RackEvent.Moved({ id, row: origin.row, index: origin.index }),
      }),
  });
  return {
    ...still(then, back),
    moved,
    said: `Put back ${placeOf(back, id)}`,
    handled: true,
  };
};

const dropped = (rows: Rows, id: string, ended: boolean): Stepped => ({
  ...still(Grip.Idle(), rows),
  said: `Dropped ${placeOf(rows, id)}`,
  ended,
});

const fromIdle = (touch: Touch, rows: Rows): Stepped =>
  Match.value(touch).pipe(
    Match.when({ _tag: "Down", id: Match.string }, ({ id, x, y }) =>
      still(Grip.Pending({ id, x, y }), rows),
    ),
    Match.when({ _tag: "Activate" }, ({ id }) =>
      Option.match(findModule(rows, id), {
        onNone: () => still(Grip.Idle(), rows),
        onSome: (at) => ({
          ...still(Grip.Lifted({ id, origin: spotOf(at) }), rows),
          said: `Lifted ${placeOf(rows, id)} ${instructions}`,
        }),
      }),
    ),
    Match.orElse(() => still(Grip.Idle(), rows)),
  );

// A press pulled far enough is a drag of the module under it.
const pulled = (pending: Extract<Grip, { _tag: "Pending" }>, x: number, y: number, rows: Rows) =>
  Option.match(
    Option.filter(
      findModule(rows, pending.id),
      () => Math.hypot(x - pending.x, y - pending.y) >= pull,
    ),
    {
      onNone: () => still(pending, rows),
      onSome: (at): Stepped => ({
        ...still(Grip.Dragging({ id: pending.id, origin: spotOf(at) }), rows),
        capture: true,
      }),
    },
  );

const fromPending = (pending: Extract<Grip, { _tag: "Pending" }>, touch: Touch, rows: Rows) =>
  Touch.$match(touch, {
    Move: ({ x, y }) => pulled(pending, x, y, rows),
    Up: () => still(Grip.Idle(), rows),
    Lost: () => still(Grip.Idle(), rows),
    Down: () => still(pending, rows),
    Activate: () => still(pending, rows),
    Key: () => still(pending, rows),
    Left: () => still(pending, rows),
  });

// Where the dragged module would go for a pointer over `row` with its left edge at `left`.
const aim = (rows: Rows, room: number, grip: Grip, id: string, row: number, left: number) =>
  Option.match(findModule(rows, id), {
    onNone: () => still(grip, rows),
    onSome: (at) => {
      const target = Math.min(rows.length - 1, Math.max(0, Math.round(row) || 0));
      const others = rows[target]!.filter((module) => module.id !== id);
      const index = dropIndex(others, left, at.module.width);
      return Bool.match(target === at.row && index === at.index, {
        onTrue: () => still(grip, rows),
        onFalse: () => tried(grip, rows, id, moveModule(rows, room, id, target, index), false),
      });
    },
  });

const fromDragging = (
  dragging: Extract<Grip, { _tag: "Dragging" }>,
  touch: Touch,
  rows: Rows,
  room: number,
) =>
  Touch.$match(touch, {
    Move: ({ row, left }) => {
      const aimed = aim(rows, room, dragging, dragging.id, row, left);
      // While dragging, only a refusal is worth saying: the module is under the pointer.
      return {
        ...aimed,
        said: Bool.match(aimed.moved === undefined, {
          onTrue: () => aimed.said,
          onFalse: () => undefined,
        }),
      };
    },
    Up: () => dropped(rows, dragging.id, true),
    Lost: () => ({
      ...putBack(rows, room, dragging.id, dragging.origin, Grip.Idle()),
      ended: true,
    }),
    Key: ({ key }) =>
      Bool.match(key === "Escape", {
        onTrue: () => putBack(rows, room, dragging.id, dragging.origin, Grip.Spent()),
        onFalse: () => still(dragging, rows),
      }),
    Down: () => still(dragging, rows),
    Activate: () => still(dragging, rows),
    Left: () => still(dragging, rows),
  });

// A key pressed while a module is lifted: an arrow moves it, Escape puts it back.
const keyed = (lifted: Extract<Grip, { _tag: "Lifted" }>, key: string, rows: Rows, room: number) =>
  Match.value(key).pipe(
    Match.when("Escape", () => putBack(rows, room, lifted.id, lifted.origin, Grip.Idle())),
    Match.when(
      (pressed) => pressed in arrows,
      (pressed) =>
        tried(lifted, rows, lifted.id, nudgeModule(rows, room, lifted.id, arrows[pressed]!), true),
    ),
    Match.orElse(() => still(lifted, rows)),
  );

const fromLifted = (
  lifted: Extract<Grip, { _tag: "Lifted" }>,
  touch: Touch,
  rows: Rows,
  room: number,
) =>
  Touch.$match(touch, {
    Key: ({ key }) => keyed(lifted, key, rows, room),
    Activate: () => dropped(rows, lifted.id, false),
    Left: () => dropped(rows, lifted.id, false),
    Down: () => still(lifted, rows),
    Move: () => still(lifted, rows),
    Up: () => still(lifted, rows),
    Lost: () => still(lifted, rows),
  });

/** What one touch does to the hand and the rack. */
export const rackStep = (grip: Grip, touch: Touch, rows: Rows, room: number): Stepped =>
  Grip.$match(grip, {
    Idle: () => fromIdle(touch, rows),
    Pending: (pending) => fromPending(pending, touch, rows),
    Dragging: (dragging) => fromDragging(dragging, touch, rows, room),
    Lifted: (lifted) => fromLifted(lifted, touch, rows, room),
    Spent: () =>
      Touch.$match(touch, {
        Up: () => ({ ...still(Grip.Idle(), rows), ended: true }),
        Lost: () => still(Grip.Idle(), rows),
        Down: () => still(grip, rows),
        Move: () => still(grip, rows),
        Activate: () => still(grip, rows),
        Key: () => still(grip, rows),
        Left: () => still(grip, rows),
      }),
  });

// THE HAND ON THE PAGE

const ModuleSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  width: Schema.Number,
});
const Args = { rows: Schema.Array(Schema.Array(ModuleSchema)), room: Schema.Number };

interface SteerArgs {
  readonly rows: Rows;
  readonly room: number;
}

const Message = UiSchema.TaggedEnum({
  Moved: { id: Schema.String, row: Schema.Number, index: Schema.Number },
  Said: { text: Schema.String },
});
type Message = typeof Message.Type;

const elementIn = <E extends Element>(
  target: EventTarget | null,
  selector: string,
  rack: Element,
) =>
  Option.filter(
    Option.flatMap(
      Option.liftPredicate(target, (it): it is Element => it instanceof Element),
      (element) => Option.fromNullishOr(element.closest<E & HTMLElement>(selector)),
    ),
    (found) => rack.contains(found),
  );

// The hand over one rack: the pointer and keys in, `rackStep` deciding, and the rack's
// elements told what that means for the module in hand.
const steering = (status: HTMLElement, first: SteerArgs, emit: (message: Message) => void) => {
  const doc = status.ownerDocument;
  const view = doc.defaultView;
  const rack = status.parentElement ?? status;
  let args = first;
  let grip: Grip = Grip.Idle();
  let grab = { x: 0, y: 0 };
  let pointer = { x: 0, y: 0 };
  let lastSaid = "";
  // The module whose move key last took a key. Keys can outrun the caller's drawing: a
  // module moved and dropped before its new place shows loses its key when it is drawn
  // afresh, and the focus falls to the page. This is the key that gets it back.
  let keyed: string | undefined;

  const all = (selector: string) => Array.from(rack.querySelectorAll<HTMLElement>(selector));
  const cellOf = (id: string) =>
    all("[data-rack-module]").find((cell) => cell.dataset.rackModule === id);
  const unit = () => rack.clientWidth / Math.max(1, args.room);
  // One unit is the rack's width over its room, written in pixels where the rows are, so
  // every face inside reads the same length.
  // A rack not yet laid out has no width to share: it keeps the fallback until it has.
  const fit = () =>
    given(rack.querySelector<HTMLElement>("[data-rack-rows]") ?? undefined, (rows) =>
      given(Option.getOrUndefined(Option.liftPredicate(unit(), (each) => each > 0)), (each) =>
        rows.style.setProperty("--rack-unit", `${each}px`),
      ),
    );

  const held = () =>
    Grip.$match(grip, {
      Dragging: ({ id }) => id,
      Lifted: ({ id }) => id,
      Idle: () => undefined,
      Pending: () => undefined,
      Spent: () => undefined,
    });
  // The module in hand stands out from the rack; a dragged one follows the pointer, from
  // wherever the rack has put it so far.
  const sync = () => {
    const id = held();
    const box = rack.getBoundingClientRect();
    for (const cell of all("[data-rack-module]")) {
      const mine = cell.dataset.rackModule === id;
      Bool.match(mine, {
        onTrue: () => cell.setAttribute("data-rack-lifted", ""),
        onFalse: () => cell.removeAttribute("data-rack-lifted"),
      });
      const dragged = mine && grip._tag === "Dragging";
      cell.style.transform = Bool.match(dragged, {
        onTrue: () =>
          `translate(${pointer.x - grab.x - (box.left + rack.clientLeft + cell.offsetLeft)}px, ` +
          `${pointer.y - grab.y - (box.top + rack.clientTop + cell.offsetTop)}px)`,
        onFalse: () => "",
      });
    }
    // A dragged module carries its ports with it: the cables over the rack follow them.
    Bool.match(grip._tag === "Dragging", {
      onTrue: () => rack.dispatchEvent(new Event(rackMoved, { bubbles: true })),
      onFalse: () => undefined,
    });
    // A module moved by key may be drawn afresh in its new row: its key keeps the focus.
    Bool.match(grip._tag === "Lifted", {
      onTrue: () =>
        given(id, (lifted) =>
          given(
            cellOf(lifted)?.querySelector<HTMLElement>("[data-rack-move]") ?? undefined,
            (key) =>
              Bool.match(doc.activeElement === key, {
                onTrue: () => undefined,
                onFalse: () => key.focus(),
              }),
          ),
        ),
      onFalse: () => undefined,
    });
    // A focus that fell to the page when the module's key went goes back to it.
    given(keyed, (id) =>
      given(cellOf(id)?.querySelector<HTMLElement>("[data-rack-move]") ?? undefined, (key) =>
        Bool.match(doc.activeElement === null || doc.activeElement === doc.body, {
          onTrue: () => key.focus(),
          onFalse: () => undefined,
        }),
      ),
    );
  };
  let frame: number | undefined;
  const later = () => {
    frame ??= requestAnimationFrame(() => {
      frame = undefined;
      sync();
    });
  };

  const feed = (touch: Touch, event?: Event) => {
    const before = grip;
    const next = rackStep(grip, touch, args.rows, args.room);
    grip = next.grip;
    // The caller will send the new order back; until it does, the hand works from its own.
    args = { ...args, rows: next.rows };
    Bool.match(next.capture && event instanceof PointerEvent, {
      onTrue: () => attempt(() => rack.setPointerCapture((event as PointerEvent).pointerId)),
      onFalse: () => undefined,
    });
    Bool.match(next.ended, { onTrue: () => swallowClick(doc), onFalse: () => undefined });
    Bool.match(next.handled, { onTrue: () => event?.preventDefault(), onFalse: () => undefined });
    given(next.moved, (moved) => emit(Message.Moved(moved)));
    given(next.said, (text) =>
      // A drag over a full row would say the same thing on every pointer move.
      Bool.match(before._tag === "Dragging" && text === lastSaid, {
        onTrue: () => undefined,
        onFalse: () => {
          lastSaid = text;
          emit(Message.Said({ text }));
        },
      }),
    );
    sync();
    later();
  };

  const rowAt = (y: number) => {
    const rows = all("[data-rack-row]");
    const index = Math.min(
      rows.length - 1,
      rows.filter((row) => row.getBoundingClientRect().bottom < y).length,
    );
    return { index, left: rows[index]?.getBoundingClientRect().left ?? 0 };
  };

  const down = (event: PointerEvent) =>
    given(primary(event.button, event), (pressed) => {
      const cell = Option.flatMap(elementIn(pressed.target, "[data-rack-grip]", rack), (strip) =>
        Option.fromNullishOr(strip.closest<HTMLElement>("[data-rack-module]")),
      );
      Option.match(cell, {
        onNone: () => undefined,
        onSome: (it) => {
          const box = it.getBoundingClientRect();
          grab = { x: pressed.clientX - box.left, y: pressed.clientY - box.top };
        },
      });
      pointer = { x: pressed.clientX, y: pressed.clientY };
      feed(
        Touch.Down({
          id: Option.getOrUndefined(Option.map(cell, (it) => it.dataset.rackModule ?? "")),
          x: pressed.clientX,
          y: pressed.clientY,
        }),
        pressed,
      );
    });
  const move = (event: PointerEvent) => {
    pointer = { x: event.clientX, y: event.clientY };
    const row = rowAt(event.clientY);
    feed(
      Touch.Move({
        x: event.clientX,
        y: event.clientY,
        row: row.index,
        left: (event.clientX - grab.x - row.left) / unit(),
      }),
      event,
    );
  };
  const up = (event: PointerEvent) => feed(Touch.Up(), event);
  const lost = (event: PointerEvent) => feed(Touch.Lost(), event);
  const click = (event: MouseEvent) =>
    Option.match(elementIn(event.target, "[data-rack-move]", rack), {
      onNone: () => undefined,
      onSome: (key) => {
        keyed = key.dataset.rackMove;
        feed(Touch.Activate({ id: key.dataset.rackMove ?? "" }), event);
      },
    });
  // Keys on a move key, and Escape anywhere while a module is being dragged.
  const key = (event: KeyboardEvent) =>
    Bool.match(
      grip._tag === "Dragging" || Option.isSome(elementIn(event.target, "[data-rack-move]", rack)),
      {
        onTrue: () => {
          keyed =
            Option.getOrUndefined(
              Option.map(
                elementIn(event.target, "[data-rack-move]", rack),
                (key) => key.dataset.rackMove,
              ),
            ) ?? keyed;
          feed(Touch.Key({ key: event.key }), event);
        },
        onFalse: () => undefined,
      },
    );
  // A press anywhere, or the focus put somewhere else, means the person has moved on.
  const forget = () => {
    keyed = undefined;
  };
  const focusIn = (event: FocusEvent) =>
    Bool.match(
      Option.isSome(elementIn(event.target, "[data-rack-move]", rack)) &&
        (event.target as HTMLElement).dataset.rackMove === keyed,
      { onTrue: () => undefined, onFalse: forget },
    );
  const outside = (target: EventTarget | null) => target instanceof Node && !rack.contains(target);
  const focusOut = (event: FocusEvent) =>
    Bool.match(outside(event.relatedTarget), {
      onTrue: () => feed(Touch.Left(), event),
      onFalse: () => undefined,
    });
  const pressElsewhere = (event: PointerEvent) =>
    Bool.match(outside(event.target) && grip._tag === "Lifted", {
      onTrue: () => feed(Touch.Left(), event),
      onFalse: () => undefined,
    });

  const onRack = [
    ["pointerdown", down],
    ["pointermove", move],
    ["pointerup", up],
    ["pointercancel", lost],
    ["click", click],
    ["focusout", focusOut],
  ] as const;
  const onDoc = [
    ["keydown", key],
    ["pointerdown", pressElsewhere],
    ["pointerdown", forget],
    ["focusin", focusIn],
  ] as const;
  for (const [name, listener] of onRack) rack.addEventListener(name, listener as EventListener);
  for (const [name, listener] of onDoc) doc.addEventListener(name, listener as EventListener);
  const observer = given(view?.ResizeObserver, (Observer) => new Observer(fit));
  observer?.observe(rack);
  fit();

  return {
    update: (next: SteerArgs) => {
      args = next;
      fit();
      sync();
      later();
    },
    stop: () => {
      given(frame, cancelAnimationFrame);
      for (const [name, listener] of onRack)
        rack.removeEventListener(name, listener as EventListener);
      for (const [name, listener] of onDoc)
        doc.removeEventListener(name, listener as EventListener);
      observer?.disconnect();
      grip = Grip.Idle();
      attempt(sync);
    },
  };
};
export { steering as rackSteering };

type Steering = ReturnType<typeof steering>;

const steerOver = (status: HTMLElement, args: SteerArgs, changes: Stream.Stream<SteerArgs>) =>
  Stream.callback<Message>((queue) => {
    const start = Effect.sync(() => steering(status, args, (out) => Queue.offerUnsafe(queue, out)));
    const stop = (running: Steering) => Effect.sync(running.stop);
    return Effect.acquireRelease(start, stop).pipe(
      Effect.flatMap((running) =>
        Effect.forkScoped(
          Stream.runForEach(changes, (next) => Effect.sync(() => running.update(next))),
        ),
      ),
    );
  });

/** The pointer and keys over the rack the live region sits in. */
export const Steer = Mount.makeStream("RackSteer", { args: Args }, steerOver);

const visuallyHidden = Style.make({
  position: "absolute",
  width: "1px",
  height: "1px",
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
});

// The rack's voice, and the hand behind it. A message said twice is still said twice: a
// space that comes and goes makes it new to the screen reader.
export const RackHand = Html.component({
  name: "RackHand",
  props: Schema.Struct(Args),
  model: Schema.Struct({ said: Schema.String, again: Schema.Boolean }),
  message: Message,
  events: RackEvent,
}).make({
  init: () => ({ said: "", again: true }),
  update: ($, message) =>
    Message.match(message, {
      Moved: (moved) => $.emit(RackEvent.Moved(moved)),
      Said: ({ text }) => $.set({ said: text, again: !$.model.again }),
    }),
  view: (h, model) =>
    h.div
      .attrs({ role: "status", "aria-live": "polite" })
      .pipe(css(visuallyHidden))
      .onMount(Steer({ rows: h.props.rows, room: h.props.room }))
      .children(`${model.said}${["", " "][Number(model.again)]}`),
});

// THE CASE

// A row is 3U: 133.35 mm, of which the panel covers 128.5. The rest is the rails' lips.
const rowUnits = 133.35 / 5.08;
const lipUnits = (133.35 - 128.5) / 2 / 5.08;
const units = (count: number) => `calc(${Math.round(count * 1000) / 1000} * ${rackUnit})`;

const skin = {
  rack: Style.make({
    position: "relative",
    display: "block",
    width: "100%",
    background: "#0c0c0d",
  }),
  // Rows and cells stay unpositioned, so a cell's offset is measured from the rack.
  rows: Style.make({ display: "grid", width: "100%" }),
  // A row: a rail's lip above and below, and the panels between, over the dark slot the
  // panels' screws run in.
  row: Style.make({
    display: "grid",
    gridTemplateRows: `${units(lipUnits)} 1fr ${units(lipUnits)}`,
    height: units(rowUnits),
    background: "linear-gradient(180deg, #050505, #111214 50%, #050505)",
  }),
  // The panels, side by side, unpositioned so a cell's offset is still the rack's.
  strip: Style.make({ display: "flex", alignItems: "center", minHeight: "0" }),
  cell: Style.make({
    position: "relative",
    flex: "none",
    // Lifted, the module is drawn out of the rack towards the hand: above the rest, its
    // shadow deeper and further below it, and nothing about it springs or glows.
  }).pipe(
    Style.when(When.data("rack-lifted"), {
      zIndex: "2",
      filter: "drop-shadow(0 10px 14px rgb(0 0 0 / 0.75)) drop-shadow(0 2px 3px rgb(0 0 0 / 0.6))",
    }),
  ),
  // The key a keyboard moves the module by, on the title strip, with a finger grip on it.
  move: Style.make({
    appearance: "none",
    border: "0",
    padding: "0",
    margin: "0",
    width: units(1.1),
    height: units(0.5),
    borderRadius: units(0.08),
    color: "inherit",
    cursor: "grab",
    background: "none",
    opacity: "0.45",
  }).pipe(
    Style.when(When.focusVisible, {
      opacity: "1",
      outline: `2px solid ${tokens.accent}`,
      outlineOffset: "3px",
    }),

    Style.when(forcedFocus, { outline: "2px solid Highlight" }),
  ),
};

const moveKey = <M>(h: Html.H<M>, module: Module) =>
  h.button
    .key("move")
    .attrs({ type: "button", "data-rack-move": module.id, "aria-label": `Move ${module.label}` })
    .pipe(css(skin.move))
    .children(FingerGrip(h));

/**
 * A case of modules in rows. `face` draws each module, given the key the rack moves it by:
 * pass that to `SynthPanel` as its `grip`, so it sits in the title strip, the only place a
 * pointer picks the module up. A row's free units are filled with a blank panel.
 *
 * The rack reports a move as `onMoved`; the caller makes it with `moveModule` and sends
 * the new rows back. Put `Cables` in the rack after it, with a `layout` that changes when
 * the order does, and the cables follow the modules.
 */
export const Rack = <M>(
  h: Html.H<M>,
  options: {
    readonly rows: Rows;
    /** How many units each row holds. */
    readonly room: number;
    /** What the rack is, for assistive technology. "Rack" if not given. */
    readonly label?: string | undefined;
    readonly onMoved: (moved: RackEvent) => M;
  },
  face: (module: Module, grip: View.Children<M, never>[number]) => View.Children<M, never>[number],
) =>
  h.div
    .attrs({ role: "group", "aria-label": options.label ?? "Rack", "data-rack": "" })
    .pipe(css(skin.rack))
    .children(
      h.div
        .key("rows")
        .attr("data-rack-rows", "")
        .pipe(css(skin.rows))
        .children(
          ...options.rows.map((row, r) =>
            h.div
              .key(`row-${r}`)
              .attr("data-rack-row", String(r))
              .pipe(css(skin.row, Var.bind(railHeight, units(lipUnits))))
              .children(
                Rail(h, { edge: "Top" }).key("rail-top"),
                h.div
                  .key("strip")
                  .pipe(css(skin.strip))
                  .children(
                    ...row.map((module) =>
                      h.div
                        .key(module.id)
                        .attrs({
                          "data-rack-module": module.id,
                          "data-units": String(module.width),
                        })
                        .pipe(css(skin.cell))
                        .children(face(module, moveKey(h, module))),
                    ),
                    given(
                      Option.getOrUndefined(
                        Option.liftPredicate(unitsFree(row, options.room), (free) => free > 0),
                      ),
                      (free) => Blank(h, { width: free }).key("blank").attr("data-rack-blank", ""),
                    ),
                  ),
                Rail(h, { edge: "Bottom" }).key("rail-bottom"),
              ),
          ),
        ),
      RackHand(h, {
        key: "hand",
        props: { rows: options.rows, room: options.room },
        onEmit: options.onMoved,
      }),
    );
