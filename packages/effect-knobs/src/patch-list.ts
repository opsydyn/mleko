import { UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { css } from "@pleat/ui";
import { Array as Arr, Option, Schema } from "effect";

import { SignalKind, signalColours } from "./signal.ts";
import { normalsInForce } from "./patch.ts";
import { listSkin as skin, visuallyHidden } from "./list-skin.ts";

// The whole patch as a list, for anyone who would rather read it than trace cables: a
// patch sheet. It is how a screen reader reviews the patch and takes a cable out. The patch
// is the caller's: a row's button only asks for its cable to come out.

/** A cable taken out, in the words `patchStep` and `applyPatch` use. */
export const PatchListEvent = UiSchema.TaggedEnum({
  Unpatched: { from: Schema.String, to: Schema.String },
});

const Message = UiSchema.TaggedEnum({
  Pressed: { index: Schema.Number, from: Schema.String, to: Schema.String },
  Focused: {},
});

const CableSchema = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  colour: Schema.optional(Schema.String),
});
type Cable = typeof CableSchema.Type;

const Props = Schema.Struct({
  cables: Schema.Array(CableSchema),
  // Every port a cable may name, and what to call it: "Filter in".
  // What each carries, if not audio, colours a cable given no colour of its own.
  ports: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      label: Schema.String,
      kind: Schema.optionalKey(SignalKind),
    }),
  ),
  label: Schema.optional(Schema.String),
  // The inputs' defaults: those in force are listed apart, as defaults and not cables.
  normals: Schema.optionalKey(Schema.Array(CableSchema)),
});
type Props = typeof Props.Type;

// As `Cables` draws a cable with no colour of its own: in the colour of its output's kind.
const colourOf = (props: Props, cable: Cable) =>
  cable.colour ??
  signalColours[
    Option.getOrElse(
      Option.flatMap(
        Arr.findFirst(props.ports, (port) => port.id === cable.from),
        (port) => Option.fromUndefinedOr(port.kind),
      ),
      () => "Audio" as const,
    )
  ];

const List = Html.ref("PatchList", "section");
const Unpatch = Html.ref("PatchListUnpatch", "button");
const keyOf = (cable: Cable) => `${cable.from}>${cable.to}`;

const nameOf = (props: Props, id: string) =>
  Option.match(
    Arr.findFirst(props.ports, (port) => port.id === id),
    { onNone: () => id, onSome: (port) => port.label },
  );

// Where focus goes once a row is gone, so it never falls back to the page: the row that
// takes its place, else the one before it, else the list, which then says it is empty.
const focusAfter = (cables: ReadonlyArray<Cable>, index: number) =>
  Option.match(
    Option.orElse(Arr.get(cables, index + 1), () => Arr.get(cables, index - 1)),
    {
      onNone: () => HtmlCommand.focus(List, () => Message.Focused()),
      onSome: (cable) => HtmlCommand.focus(Unpatch.at(keyOf(cable)), () => Message.Focused()),
    },
  );

/**
 * The patch as a list of cables, each with a button that asks for it to come out. Give it
 * the ports' labels so each row reads as a person would say it: "Oscillator out to Filter in".
 */
export const PatchList = Html.component({
  name: "PatchList",
  props: Props,
  message: Message,
  events: PatchListEvent,
  model: Schema.Struct({}),
}).make({
  init: () => ({}),
  update: ($, message) =>
    Message.match(message, {
      Pressed: ({ index, from, to }) =>
        $.emit(PatchListEvent.Unpatched({ from, to })).run(focusAfter($.props.cables, index)),
      Focused: () => $.set($.model),
    }),
  view: (h) => {
    const props = h.props;
    const rows = props.cables.map((cable, index) => {
      const [from, to] = [nameOf(props, cable.from), nameOf(props, cable.to)];
      const colour = colourOf(props, cable);
      return h.li
        .key(keyOf(cable))
        .pipe(css(skin.row))
        .children(
          h.span
            .attr("aria-hidden", "true")
            .attr("data-colour", colour)
            .attr("style", `background-color: ${colour}`)
            .pipe(css(skin.swatch)),
          h.span
            .attr("data-part", "route")
            .pipe(css(skin.route))
            .children(
              from,
              h.span.attr("aria-hidden", "true").pipe(css(skin.arrow)),
              h.span.pipe(css(visuallyHidden)).children(" to "),
              to,
            ),
          h.button
            .ref(Unpatch.at(keyOf(cable)))
            .attr("type", "button")
            .attr("aria-label", `Unpatch ${from} from ${to}`)
            .pipe(css(skin.button))
            .on("click", () => Message.Pressed({ index, from: cable.from, to: cable.to }))
            .children("Unpatch"),
        );
    });
    const body = Arr.match(rows, {
      onEmpty: () => h.p.key("empty").pipe(css(skin.empty)).children("No cables."),
      onNonEmpty: (items) =>
        h.ul
          .key("cables")
          .pipe(css(skin.rows))
          .children(...items),
    });
    // The defaults in force, each read as its route; plugging a cable into the input is
    // what replaces one, so they have no button.
    const defaults = normalsInForce(props.normals ?? [], props.cables).map((normal) =>
      h.li
        .key(keyOf(normal))
        .attr("data-default", "")
        .pipe(css(skin.row, skin.quiet))
        .children(
          h.span.attr("aria-hidden", "true").pipe(css(skin.ring)),
          h.span
            .attr("data-part", "route")
            .pipe(css(skin.route))
            .children(
              nameOf(props, normal.from),
              h.span.attr("aria-hidden", "true").pipe(css(skin.arrow)),
              h.span.pipe(css(visuallyHidden)).children(" to "),
              nameOf(props, normal.to),
            ),
        ),
    );
    return h.section
      .ref(List)
      .attr("aria-label", props.label ?? "Patch")
      .attr("tabindex", "-1")
      .pipe(css(skin.root))
      .children(
        body,
        ...Arr.match(defaults, {
          onEmpty: () => [],
          onNonEmpty: (items) => [
            h.p
              .key("defaults-caption")
              .attr("aria-hidden", "true")
              .pipe(css(skin.caption))
              .children("Defaults"),
            h.ul
              .key("defaults")
              .attr("aria-label", "Defaults")
              .pipe(css(skin.rows))
              .children(...items),
          ],
        }),
      );
  },
});
