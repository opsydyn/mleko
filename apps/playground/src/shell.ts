import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Schema } from "effect";
import { StatusLine } from "@opsydyn/effect-knobs";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { brandName, skins, wordmark, type Skin } from "./brand/brand";
import { KeepChoice, oneOf, RecallChoice } from "./choices";

const presetDropHint = Style.make({
  position: "fixed",
  inset: "8px",
  zIndex: "1",
  pointerEvents: "none",
  display: "grid",
  placeItems: "center",
  border: "2px dashed #e8ad76",
  background: "rgb(16 17 19 / 65%)",
  color: "white",
  fontSize: "clamp(1rem, 3vw, 2rem)",
});

const files = { files: Schema.Array(Schema.instanceOf(File)) };
// The theme is kept between visits under this key.
const Skin = Schema.Literals(skins);
const skinKey = "mleko/skin";
const Messages = UiSchema.TaggedEnum({
  Enter: {},
  Leave: {},
  Drop: files,
  Repair: {},
  ToggleSkin: {},
  SkinRecalled: { skin: Skin },
  SkinKept: { kept: Schema.Boolean },
});
const Events = UiSchema.TaggedEnum({ Repair: {}, Drop: files, Skinned: { skin: Skin } });

const recallSkin = RecallChoice.make({ key: skinKey }).pipe(
  Command.map((value) => Messages.SkinRecalled({ skin: oneOf(skins, value, "Standard") })),
);
const keepSkin = (skin: Skin) =>
  KeepChoice.make({ key: skinKey, value: skin }).pipe(
    Command.map((kept) => Messages.SkinKept({ kept })),
  );
const other = (skin: Skin): Skin => (skin === "Mleko" ? "Standard" : "Mleko");

export const Shell = Html.component({
  name: "Playground",
  props: Schema.Struct({
    triangle: Schema.Boolean,
    acceptsPresets: Schema.Boolean,
    repairLabel: Schema.optional(Schema.String),
  }),
  // `kept` is false once storage has refused the theme: it then lasts this visit only.
  model: Schema.Struct({ dragging: Schema.Boolean, skin: Skin, kept: Schema.Boolean }),
  message: Messages,
  events: Events,
}).make({
  init: ($) => $.set({ dragging: false, skin: "Standard", kept: true }).run(recallSkin),
  update: {
    Enter: ($) => $.evolve({ dragging: true }),
    Leave: ($) => $.evolve({ dragging: false }),
    Drop: ($, { files }) => $.evolve({ dragging: false }).emit(Events.Drop({ files })),
    Repair: ($) => $.emit(Events.Repair()),
    ToggleSkin: ($) => {
      const skin = other($.model.skin);
      return $.evolve({ skin }).run(keepSkin(skin)).emit(Events.Skinned({ skin }));
    },
    SkinRecalled: ($, { skin }) => $.evolve({ skin }).emit(Events.Skinned({ skin })),
    SkinKept: ($, { kept }) => $.evolve({ kept }),
  },
  view: (h, { dragging, skin, kept }) => {
    const main = h.props.acceptsPresets
      ? h.main
          .dropTarget({ accepts: ["Files"], dropEffect: "copy" })
          .on("dragenter", Messages.Enter())
          .on("dragleave", Messages.Leave())
          .on("drop", ({ files }) => Messages.Drop({ files }))
      : h.main;
    return main.attr("data-skin", skin).children(
      h.header(
        // The wordmark is the theme's switch, on every page but the GPU triangle check.
        h.h1(
          h.props.triangle
            ? h.img.attr("src", wordmark).attr("alt", brandName)
            : h.button
                .id("skin-toggle")
                .attr("type", "button")
                .attr("aria-label", brandName + " theme")
                .attr("aria-pressed", skin === "Mleko" ? "true" : "false")
                .attr("title", kept ? brandName + " theme" : brandName + " theme · this visit only")
                .on("click", Messages.ToggleSkin())
                .children(h.img.attr("src", wordmark).attr("alt", brandName)),
        ),
        h.span
          .id("now-playing")
          .children(h.props.triangle ? "GPU host / triangle" : "First Light / stereo feedback"),
        !h.props.triangle && h.nav.id("view-controls").attr("aria-label", "Player mode").children(),
      ),
      h.canvas
        .attr(
          "aria-label",
          h.props.triangle
            ? "Vertex-coloured triangle"
            : "First Light stereo waveform and recursive trails",
        )
        .children(),
      // The desk takes files at its own slots, each for its own deck, so a file over the
      // desk is the desk's and the page's preset drop stops at its edge. A drop beside
      // the slots is caught here and goes nowhere, rather than to deck A's preset.
      !h.props.triangle &&
        h.div
          .id("dj-desk")
          .dropTarget({ accepts: ["Files"] })
          .on("drop", () => undefined)
          .children(),
      !h.props.triangle && h.div.id("dj-player-output").children(),
      // The Rack view takes files at its own modules; a drop beside them goes nowhere.
      !h.props.triangle &&
        h.div
          .id("rack-view")
          .dropTarget({ accepts: ["Files"] })
          .on("drop", () => undefined)
          .children(),
      h.footer(
        !h.props.triangle && h.strong.id("deck-a-controls-label").children("Deck A transport"),
        // The Player takes files itself: a track or preset at its slots, and a preset
        // anywhere else on it. A drop over it is caught here so the page doesn't take it too.
        h.div
          .id("controls")
          .dropTarget({ accepts: ["Files"] })
          .on("drop", () => undefined)
          .children(),
        h.props.repairLabel &&
          h.button
            .class("player-open")
            .attr("type", "button")
            .on("click", Messages.Repair())
            .children(h.props.repairLabel),
        // What the page has just done, on the desk's own display. The session writes it there.
        StatusLine(h, { text: "Starting", id: "status" }),
      ),
      h.props.acceptsPresets &&
        dragging &&
        h.div.pipe(css(presetDropHint)).children("Drop to load preset"),
    );
  },
});
