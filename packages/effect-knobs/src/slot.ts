import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Global, Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Match, Schema } from "effect";

import { given, present } from "./decide.ts";
import { forced } from "./skin.ts";
import { Icon } from "./icons.ts";
import { Lamp, type LampColour } from "./lamp.ts";

// A slot that takes files the way a deck takes a disc or a console a cartridge. The
// whole face is the way in: pressing it opens the browser's picker, and files dropped
// on it go in. What it holds, and how far it has got reading it, is the caller's to
// say, and the slot draws it: the disc's edge in the mouth, the cartridge standing in
// its port, a status lamp and a readout. Checking what it is given is the caller's
// too, since a picker's list of types is only ever a suggestion to the user.
const isFile = (value: unknown): value is File =>
  typeof File === "function" && value instanceof File;
const Files = Schema.Array(Schema.declare(isFile, { expected: "File" }));

export const SlotEvent = UiSchema.TaggedEnum({
  // The user chose these files, in the picker or by dropping them on the slot.
  Chosen: { files: Files },
});
type SlotEvent = (typeof SlotEvent)["Type"];

/** What the slot holds, as the caller knows it. */
export const SlotStatus = UiSchema.TaggedEnum({
  Empty: {},
  // Taking something in: `step` says how far it has got, e.g. "decoding", and `name`
  // what is going in, if the caller knows it.
  Reading: { step: Schema.String, name: Schema.optionalKey(Schema.String) },
  Loaded: { name: Schema.String },
  // The last thing put in could not be used, and why. `held` names what the slot still
  // holds from before, if anything: that stays in place.
  Failed: { reason: Schema.String, held: Schema.optionalKey(Schema.String) },
});
export type SlotStatus = (typeof SlotStatus)["Type"];

const Message = UiSchema.TaggedEnum({
  Entered: {},
  Left: {},
  Dropped: { files: Files },
  Picked: { files: Files },
});
type Message = (typeof Message)["Type"];

const media = ["Disc", "Cartridge"] as const;

const Props = Schema.Struct({
  /** What the slot loads, for assistive technology, e.g. "Load track for deck A". */
  label: Schema.String,
  /** What the readout says while it is empty, e.g. "LOAD TRACK". */
  legend: Schema.String,
  /** A disc slot for a deck's tracks, or a cartridge port for things it plays them with. */
  media: Schema.Literals(media),
  /** The file types the picker offers, as for an input's `accept`, e.g. [".mp3", "audio/mpeg"]. */
  accept: Schema.optionalKey(Schema.Array(Schema.String)),
  status: SlotStatus,
  /** The colour of the light round the mouth and of a cartridge label's stripe. */
  accent: Schema.optionalKey(Schema.String),
  /** Out of use: dimmed, and it takes nothing. */
  disabled: Schema.optionalKey(Schema.Boolean),
});
type Props = typeof Props.Type;

/** What a choice of `files` reports: nothing for none, or while the slot is out of use. */
const chosen = (files: ReadonlyArray<File>, disabled: boolean): ReadonlyArray<SlotEvent> =>
  Match.value({ none: files.length === 0, disabled }).pipe(
    Match.when({ none: false, disabled: false }, () => [SlotEvent.Chosen({ files })]),
    Match.orElse(() => []),
  );

/** What the readout shows. */
const readout = (status: SlotStatus, legend: string) =>
  SlotStatus.match(status, {
    Empty: () => legend,
    Reading: ({ step }) => step,
    Loaded: ({ name }) => name,
    Failed: () => "ERROR",
  });

/** What assistive technology hears beside the slot's name. */
const spoken = (status: SlotStatus) =>
  SlotStatus.match(status, {
    Empty: () => "Empty",
    Reading: ({ step, name }) =>
      "Reading" + (given(name, (named) => " " + named) ?? "") + ": " + step,
    Loaded: ({ name }) => "Holds " + name,
    Failed: ({ reason, held }) =>
      "Failed: " + reason + (given(held, (name) => ". Still holds " + name) ?? ""),
  });

// The whole of a name or reason the readout may have had to cut short.
const hint = (status: SlotStatus) =>
  SlotStatus.match(status, {
    Empty: () => undefined,
    Reading: ({ name }) => name,
    Loaded: ({ name }) => name,
    Failed: ({ reason }) => reason,
  });

// The status lamp: dark while empty, amber blinking as it reads, green once it holds
// something and red when it could not.
const lamps: Readonly<Record<SlotStatus["_tag"], LampColour>> = {
  Empty: "Green",
  Reading: "Amber",
  Loaded: "Green",
  Failed: "Red",
};

const accent = Var.string("slot-accent", { fallback: "#7fd4ff" });
const blink = Global.keyframes("effect-knobs-slot-blink", {
  "0%, 49%": { opacity: "1" },
  "50%, 100%": { opacity: "0.2" },
});
// The disc's sheen travels while it spins up.
const spin = Global.keyframes("effect-knobs-slot-spin", {
  from: { backgroundPosition: "0% 0" },
  to: { backgroundPosition: "-200% 0" },
});
// A cartridge goes down into its port.
const seat = Global.keyframes("effect-knobs-slot-seat", {
  from: { transform: "translateY(-45%)" },
  to: { transform: "translateY(0)" },
});
const over = When.data("over");
const state = (name: SlotStatus["_tag"]) => When.data("state", name);
const disabled = When.data("disabled");
const add = (declarations: Parameters<typeof Style.make>[0]) =>
  Style.merge(Style.make(declarations));

const frame = Style.make({
  position: "relative",
  display: "block",
  boxSizing: "border-box",
  width: "100%",
  height: "100%",
  // Never smaller than its readout can be read in: the caller's box decides the rest.
  minHeight: "14px",
  margin: "0",
  containerType: "size",
  userSelect: "none",
  cursor: "pointer",
  font: "inherit",
}).pipe(
  // Focus is on the picker inside, which only the keyboard shows.
  Style.when(When.pseudo(":has(:focus-visible)"), {
    outline: "2px solid #ffffff",
    outlineOffset: "3px",
  }),
  Style.when(disabled, { opacity: "0.38", cursor: "default" }),
);

// The mouth: a dark slit that lights round its edge for a hand bringing something to it.
const mouth = Style.make({
  position: "relative",
  display: "block",
  overflow: "hidden",
  borderRadius: "999px",
  background: "#030304",
  boxShadow: "inset 0 1px 2px rgb(0 0 0 / 0.95), 0 0.5px 0 rgb(255 255 255 / 0.16)",
}).pipe(
  Style.when(When.motionSafe, { transition: "box-shadow 120ms ease-out" }),
  // The slot's face is what the pointer is over: the mouth answers for it.
  Style.when(When.pseudo(":is([data-media]:hover:not([data-disabled]) *)"), {
    boxShadow: `inset 0 1px 2px rgb(0 0 0 / 0.95), 0 0 0 1px color-mix(in srgb, ${accent} 45%, transparent)`,
  }),
  Style.when(over, {
    boxShadow: `inset 0 1px 2px rgb(0 0 0 / 0.95), 0 0 0 1px ${accent}, 0 0 10px ${accent}`,
  }),
);

// In forced colours a slot's front is a line round it: its materials go with the user's
// colours, and what it holds is still read in it.
const framed = Style.when(forced, {
  background: "Canvas",
  border: "1px solid CanvasText",
  boxShadow: "none",
});
const skin = {
  // A disc deck's front: the mouth along the top, and a display beneath it.
  disc: frame.pipe(
    add({
      borderRadius: "6px",
      background: "linear-gradient(180deg, #2b2d31, #17181b)",
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.22), inset 0 -1px 0 rgb(0 0 0 / 0.5), 0 1px 2px rgb(0 0 0 / 0.6)",
    }),
    framed,
  ),
  // Laid out inside the frame, so its sizes are the frame's: container units on the
  // frame itself would be measured against whatever container is outside it.
  face: Style.make({
    position: "absolute",
    inset: "0",
    display: "grid",
    gridTemplateRows: "max(3px, 17cqh) 1fr",
    rowGap: "max(2px, 9cqh)",
    padding: "max(2px, 11cqh) 7% max(2px, 10cqh)",
  }),
  // A cartridge port: a recess with the slot's mouth at its foot.
  cartridge: frame.pipe(
    add({
      display: "flex",
      alignItems: "center",
      gap: "0.5em",
      padding: "0 max(4px, 4%)",
      borderRadius: "4px",
      background: "linear-gradient(180deg, #121315, #1d1e21)",
      boxShadow: "inset 0 1px 3px rgb(0 0 0 / 0.9), 0 0.5px 0 rgb(255 255 255 / 0.14)",
    }),
    framed,
  ),
  mouth,
  port: mouth.pipe(
    add({
      position: "absolute",
      left: "4%",
      right: "4%",
      bottom: "12cqh",
      height: "max(2px, 10cqh)",
    }),
  ),
  // The edge of a disc in the mouth, with the rainbow a pressed disc throws.
  edge: Style.make({
    position: "absolute",
    inset: "1px 8%",
    borderRadius: "999px",
    background:
      "linear-gradient(90deg, #9aa3ad, #e9ddff 16%, #bff3ff 30%, #fff4c4 44%, #ffd0e6 58%, #c8f7d8 72%, #9aa3ad 86%)",
    backgroundSize: "200% 100%",
    opacity: "0",
    pointerEvents: "none",
  }).pipe(
    Style.when(When.motionSafe, { transition: "opacity 200ms ease-out" }),
    Style.when(state("Reading"), { opacity: "0.95" }),
    Style.when(When.all(state("Reading"), When.motionSafe), {
      animation: `${spin} 0.9s linear infinite`,
    }),
    Style.when(When.data("held"), { opacity: "0.7" }),
  ),
  display: Style.make({
    display: "flex",
    alignItems: "center",
    gap: "0.5em",
    minWidth: "0",
    fontSize: "clamp(7px, 30cqh, 11px)",
    lineHeight: "1",
  }),
  cartridgeDisplay: Style.make({
    display: "flex",
    flex: "1",
    alignItems: "center",
    gap: "0.5em",
    minWidth: "0",
    paddingBottom: "8cqh",
    fontSize: "clamp(7px, 46cqh, 11px)",
    lineHeight: "1",
  }),
  lamp: Style.make({ display: "grid", flex: "none", fontSize: "0.8em" }).pipe(
    Style.when(When.all(state("Reading"), When.motionSafe), {
      animation: `${blink} 0.9s steps(1) infinite`,
    }),
  ),
  // In a port, the lamp stands clear of the mouth along its foot.
  lifted: Style.make({ marginBottom: "14cqh" }),
  // A fluorescent display's glow, red when something went wrong.
  readout: Style.make({
    flex: "1",
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: "0.08em",
    color: "#8ff7e0",
    textShadow: "0 0 4px rgb(143 247 224 / 0.55)",
  }).pipe(
    Style.when(state("Empty"), { opacity: "0.72" }),
    Style.when(state("Failed"), {
      color: "#ff6b5f",
      textShadow: "0 0 4px rgb(255 107 95 / 0.6)",
    }),
  ),
  engraving: Style.make({
    display: "grid",
    flex: "none",
    width: "1.15em",
    height: "1.15em",
    color: "#a3a8ab",
    opacity: "0.8",
  }),
  // The cartridge: moulded plastic standing in the port, with a paper label.
  body: Style.make({
    position: "relative",
    display: "flex",
    flex: "1",
    alignItems: "center",
    alignSelf: "stretch",
    minWidth: "0",
    margin: "max(1px, 8cqh) 0 max(2px, 16cqh)",
    padding: "0 max(4px, 7%)",
    borderRadius: "3px 3px 1px 1px",
    background:
      "repeating-linear-gradient(90deg, rgb(0 0 0 / 0.28) 0 1px, transparent 1px 3px) left / max(4px, 5%) 100% no-repeat, repeating-linear-gradient(90deg, rgb(0 0 0 / 0.28) 0 1px, transparent 1px 3px) right / max(4px, 5%) 100% no-repeat, linear-gradient(180deg, #5a5d63, #2c2e32)",
    boxShadow: "inset 0 0.5px 0 rgb(255 255 255 / 0.35), 0 1px 2px rgb(0 0 0 / 0.7)",
  }).pipe(
    Style.when(When.all(state("Reading"), When.motionSafe), {
      animation: `${seat} 0.45s cubic-bezier(0.3, 1.4, 0.5, 1) both`,
    }),
  ),
  sticker: Style.make({
    display: "block",
    flex: "1",
    minWidth: "0",
    padding: "0.18em 0.45em",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    borderTop: `2px solid ${accent}`,
    borderRadius: "1px",
    background: "#ece4d0",
    color: "#1f1d1a",
    fontFamily: "ui-sans-serif, system-ui, sans-serif",
    fontSize: "clamp(7px, 40cqh, 10.5px)",
    fontWeight: "700",
    lineHeight: "1.1",
    letterSpacing: "0.04em",
    textTransform: "uppercase",
  }),
  // The picker itself is out of sight: pressing anywhere on the slot opens it.
  picker: Style.make({
    position: "absolute",
    width: "1px",
    height: "1px",
    margin: "0",
    padding: "0",
    opacity: "0",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
  }),
};

const lamp = <M>(h: Html.H<M>, status: SlotStatus, lift = false) =>
  h.span
    .attr("data-state", status._tag)
    .pipe(css(skin.lamp, lift && skin.lifted))
    .children(
      Lamp(h, {
        kind: "Round",
        colour: lamps[status._tag],
        level: Bool.match(status._tag !== "Empty", { onTrue: () => 1, onFalse: () => 0 }),
      }),
    );

const shown = <M>(h: Html.H<M>, props: Props) =>
  h.span
    .attr("data-part", "readout")
    .attr("data-state", props.status._tag)
    .pipe(css(skin.readout))
    .children(readout(props.status, props.legend));

// The eject mark printed beside the readout: the way in.
const mark = <M>(h: Html.H<M>) =>
  h.span.attr("aria-hidden", "true").pipe(css(skin.engraving)).children(Icon(h, "eject"));

const discFace = <M>(h: Html.H<M>, props: Props, over: "" | undefined) => [
  h.span.pipe(css(skin.face)).children(
    h.span
      .attr("data-part", "mouth")
      .attr("data-over", over)
      .pipe(css(skin.mouth))
      .children(
        h.span
          .attr("data-part", "edge")
          .attr("data-state", props.status._tag)
          .attr("data-held", present(holds(props.status)))
          .pipe(css(skin.edge)),
      ),
    h.span
      .attr("data-part", "display")
      .pipe(css(skin.display))
      .children(lamp(h, props.status), shown(h, props), mark(h)),
  ),
];

// What the slot holds, if anything: what it took in, or what it kept from before a
// file it could not use.
const holding = (status: SlotStatus) =>
  SlotStatus.match(status, {
    Empty: () => undefined,
    Reading: () => undefined,
    Loaded: ({ name }) => name,
    Failed: ({ held }) => held,
  });
const holds = (status: SlotStatus) => holding(status) !== undefined;

// A cartridge stands in the port while it is read and while the port holds it;
// otherwise the port shows the readout.
const inPort = (status: SlotStatus) => status._tag === "Reading" || holds(status);

// What a cartridge's label says: what is going in, or what the port holds.
const printed = (status: SlotStatus) =>
  SlotStatus.match(status, {
    Empty: () => "",
    Reading: ({ name }) => name ?? "",
    Loaded: ({ name }) => name,
    Failed: ({ held }) => held ?? "",
  });

const cartridgeFace = <M>(h: Html.H<M>, props: Props, over: "" | undefined) => [
  h.span.attr("data-part", "mouth").attr("data-over", over).pipe(css(skin.port)),
  Bool.match(inPort(props.status), {
    onTrue: () =>
      h.span
        .attr("data-part", "cartridge")
        .attr("data-state", props.status._tag)
        .pipe(css(skin.body))
        .children(h.span.pipe(css(skin.sticker)).children(printed(props.status))),
    onFalse: () =>
      h.span
        .attr("data-part", "display")
        .pipe(css(skin.cartridgeDisplay))
        .children(shown(h, props), mark(h)),
  }),
  lamp(h, props.status, true),
];

// The medium's own frame and the parts drawn in it.
const drawn = <M>(h: Html.H<M>, props: Props, over: "" | undefined) =>
  Match.value(props.media).pipe(
    Match.when("Cartridge", () => ({
      frame: skin.cartridge,
      parts: cartridgeFace(h, props, over),
    })),
    Match.orElse(() => ({ frame: skin.disc, parts: discFace(h, props, over) })),
  );

const picker = (h: Html.H<Message>, props: Props) =>
  h.input
    .attrs({ type: "file", "aria-label": props.label })
    .attr(
      "accept",
      given(props.accept, (types) => types.join(",")),
    )
    .attr("aria-description", spoken(props.status))
    .attr("disabled", present(props.disabled === true))
    // Emptied after each choice, so choosing the same file again reports it again.
    .value("")
    .on("change", ({ files }) => Message.Picked({ files }))
    .pipe(css(skin.picker));

export const Slot = Html.component({
  name: "Slot",
  props: Props,
  message: Message,
  events: SlotEvent,
  // Whether files are being held over the mouth.
  model: Schema.Boolean,
}).make({
  init: () => false,
  update: ($, message) => {
    const out = $.props.disabled === true;
    return Message.match(message, {
      // Drawn only while the slot is in use: see the view.
      Entered: () => $.set(true),
      Left: () => $.set(false),
      Dropped: ({ files }) => $.set(false).emit(...chosen(files, out)),
      Picked: ({ files }) => $.set($.model).emit(...chosen(files, out)),
    });
  },
  view: (h, held) => {
    const out = h.props.disabled === true;
    const over = present(held && !out);
    const face = drawn(h, h.props, over);
    return (
      h.label
        .attr("data-media", h.props.media)
        .attr("data-state", h.props.status._tag)
        .attr("data-over", over)
        .attr("data-disabled", present(out))
        .attr("title", hint(h.props.status))
        // A drop is caught even while the slot is out of use, so the browser does not
        // open the file in place of the page.
        .dropTarget({ accepts: ["Files"], dropEffect: "copy" })
        .on("dragenter", Message.Entered())
        .on("dragleave", Message.Left())
        .on("drop", ({ files }) => Message.Dropped({ files }))
        .pipe(
          css(
            face.frame,
            given(h.props.accent, (colour) => Var.bind(accent, colour)),
          ),
        )
        .children(...face.parts, picker(h, h.props))
    );
  },
});
