import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Icon, type IconName } from "@opsydyn/effect-knobs";

/** The session's views, in the order their buttons stand. */
const playerModes = ["Player", "DJ", "Rack"] as const;
export type PlayerView = (typeof playerModes)[number];
/** The video view is the single-screen Player. Demo is an action, never a link. */
export function viewFromUrl(query: URLSearchParams): PlayerView {
  const mode = query.get("mode")?.toLowerCase();
  if (mode === "video") return "Player";
  return playerModes.find((view) => view.toLowerCase() === mode) ?? "Player";
}

const Select = UiSchema.TaggedEnum({
  View: { mode: Schema.Literals(playerModes) },
  Demo: {},
});
const DemoState = Schema.Literals(["idle", "loading", "running"]);
export type DemoState = typeof DemoState.Type;

// The buttons show icons. Each keeps its word as its name, and says more on hover.
interface Face {
  readonly icon: IconName;
  readonly name: string;
  readonly hint: string;
}
const views = {
  Player: { icon: "screen", name: "Player", hint: "Player · one track and its picture" },
  DJ: { icon: "turntable", name: "DJ", hint: "DJ · two decks and a mixer" },
  Rack: { icon: "rack", name: "Rack", hint: "Rack · three pictures, patched to three screens" },
} as const satisfies Record<PlayerView, Face>;
const demoFaces = {
  idle: {
    icon: "play",
    name: "Demo",
    hint: "Demo · hear and see a two-deck mix with no files of your own",
  },
  loading: { icon: "play", name: "Loading demo…", hint: "Loading the demo…" },
  running: { icon: "stop", name: "Stop demo", hint: "Stop the demo" },
} as const satisfies Record<DemoState, Face>;

export const PlayerMode = Html.component({
  name: "Player mode",
  props: Schema.Struct({ mode: Schema.Literals(playerModes), demo: DemoState }),
  model: Schema.Null,
  message: Select,
  events: Select,
}).make({
  init: () => null,
  update: ($, event) => $.emit(event),
  view: (h) => {
    const demo: Face = demoFaces[h.props.demo];
    return h.div.children(
      playerModes.map((mode) =>
        h.button
          .key(mode)
          .attr("aria-pressed", h.props.mode === mode ? "true" : "false")
          .attr("aria-label", views[mode].name)
          .attr("title", views[mode].hint)
          .on("click", Select.View({ mode }))
          .children(Icon(h, views[mode].icon)),
      ),
      h.button
        .key("demo")
        .id("demo")
        .attr("data-demo", h.props.demo)
        .attr("aria-label", demo.name)
        .attr("title", demo.hint)
        .on("click", Select.Demo())
        .children(Icon(h, demo.icon)),
    );
  },
});
