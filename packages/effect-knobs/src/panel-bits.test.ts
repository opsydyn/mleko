import { Html } from "effect/ui/html";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style, When } from "@pleat/core";
import { Effect, Option, Schema } from "effect";

import { Bezel, bezelKinds, Inset } from "./bezel.ts";
import { Drawer } from "./drawer.ts";
import { Scribe, scribeKinds } from "./scribe.ts";
import { forced } from "./skin.ts";
import { Socket } from "./socket.ts";
import { Section } from "./surface.ts";

// A panel's small parts: the socket a jack is mounted in, the lines scribed into it, and
// the bezel round a gauge.

type Node = { readonly attrs?: Readonly<Record<string, string | undefined>> | undefined };
const styleOf = (node: Node | undefined) => Style.fromClassName(node?.attrs?.["class"] ?? "").style;
const get = (style: Style.Style, property: Parameters<typeof Style.get>[1], when = When.always) =>
  Option.getOrUndefined(Style.get(style, property, when));

const Parts = Html.component({ name: "Parts", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    h.div.children(
      Socket(h).key("idle"),
      Socket(h, { held: true, accepts: true }).key("busy"),
      ...scribeKinds.map((kind) => Scribe(h, { kind }).key(kind)),
      ...bezelKinds.map((kind) => Bezel(h, { kind }).key(kind)),
      Inset(h, { glazed: true }).key("inset"),
      Drawer(h, { open: true, label: "Open drawer" }).key("open-drawer"),
      Drawer(h, { open: false, label: "Shut drawer" }).key("shut-drawer"),
      Section(h, { title: "Flush" }).key("flush"),
      Section(h, { title: "Raised", depth: "Raised" }).key("raised"),
    ),
});

it.effect("draws a socket's washer, nut, bushing and bore, hidden and untouchable", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Parts, {});
    const [idle, busy] = s.all(Locator.attr("data-socket"));
    for (const socket of [idle, busy]) {
      expect(socket?.attrs?.["aria-hidden"]).toBe("true");
      expect(get(styleOf(socket), "pointerEvents")).toBe("none");
      expect(socket?.children).toHaveLength(4);
    }
    // Only a busy socket marks its bore held and its washer ready for the cable in hand.
    const marks = (socket: typeof idle) => [
      socket?.children?.[0]?.attrs?.["data-accepts"],
      socket?.children?.[3]?.attrs?.["data-held"],
    ];
    expect(marks(idle)).toEqual([undefined, undefined]);
    expect(marks(busy)).toEqual(["", ""]);
  }),
);

it.effect("rings a socket and fills its mouth in the text colour when colours are forced", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Parts, {});
    const [washer, nut, , bore] = (s.all(Locator.attr("data-socket"))[0]?.children ?? []).map(
      (part) => styleOf(part),
    );
    expect(get(washer!, "border", forced)).toContain("solid CanvasText");
    expect(get(nut!, "display", forced)).toBe("none");
    expect(get(bore!, "background", forced)).toBe("CanvasText");
    expect(get(bore!, "background", When.all(forced, When.data("held")))).toBe("Highlight");
  }),
);

it.effect("scribes a line as decoration, and the rules stay in forced colours", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Parts, {});
    for (const kind of scribeKinds) {
      const line = s.all(Locator.attr("data-scribe", kind))[0];
      expect(line?.attrs?.["aria-hidden"]).toBe("true");
      expect(get(styleOf(line), "pointerEvents")).toBe("none");
    }
    expect(get(styleOf(s.query(Locator.attr("data-scribe", "Across"))), "background", forced)).toBe(
      "CanvasText",
    );
  }),
);

it.effect("marks out a flush section with a scribed outline, and no other depth", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Parts, {});
    const outlines = s.all(Locator.attr("data-scribe", "Outline"));
    // One drawn on its own, and one in the flush section; none in the raised one.
    expect(outlines).toHaveLength(2);
    const flush = s.query(Locator.attr("aria-label", "Flush"));
    expect(flush?.children?.[0]?.attrs?.["data-scribe"]).toBe("Outline");
    const raised = s.query(Locator.attr("aria-label", "Raised"));
    expect(raised?.children?.some((child) => child.attrs?.["data-scribe"])).toBe(false);
  }),
);

it.effect("frames a gauge in a bezel, plain or glazed, and an inset is a bezel", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Parts, {});
    const glazed = s.all(Locator.attr("data-bezel", "Glazed"));
    expect(glazed).toHaveLength(2);
    for (const bezel of glazed) expect(bezel.attrs?.["data-surface-glazed"]).toBe("");
    expect(s.query(Locator.attr("data-bezel", "Plain"))?.attrs?.["data-surface-glazed"]).toBe(
      undefined,
    );
    expect(get(styleOf(glazed[0]), "border", forced)).toBe("1px solid CanvasText");
  }),
);

it.effect(
  "frames a screen in a television's cabinet, which is a plain bezel in forced colours",
  () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Parts, {});
      const set = s.query(Locator.attr("data-bezel", "Cathode"));
      const style = styleOf(set);
      // Deeper below the screen than round it, for the speaker, and a sheen over the glass.
      expect(get(style, "padding")).toBe("14px 14px 30px");
      expect(get(style, "backgroundImage")).toContain("repeating-linear-gradient");
      expect(get(style, "content", When.after)).toBe('""');
      expect(get(style, "pointerEvents", When.after)).toBe("none");
      // In forced colours: a thin rule, no cabinet and no sheen.
      expect(get(style, "border", forced)).toBe("1px solid CanvasText");
      expect(get(style, "backgroundImage", forced)).toBe("none");
      expect(get(style, "display", When.all(forced, When.after))).toBe("none");
      expect(set?.attrs?.["data-surface-glazed"]).toBe(undefined);
    }),
);

it.effect(
  "slides a drawer in when open; shut, it is inert, out of the window and still under reduced motion",
  () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Parts, {});
      const open = s.query(Locator.attr("aria-label", "Open drawer"));
      const shut = s.query(Locator.attr("aria-label", "Shut drawer"));
      expect(open?.attrs?.["data-drawer-open"]).toBe("");
      expect(open?.attrs?.["inert"]).toBe(undefined);
      expect(shut?.attrs?.["data-drawer-open"]).toBe(undefined);
      expect(shut?.attrs?.["inert"]).toBe("");
      const style = styleOf(shut);
      expect(get(style, "position")).toBe("fixed");
      expect(get(style, "visibility")).toBe("hidden");
      expect(get(style, "visibility", When.data("drawer-open"))).toBe("visible");
      expect(get(style, "transform", When.data("drawer-open"))).toBe("none");
      expect(get(style, "transition", When.media("(prefers-reduced-motion: reduce)"))).toBe("none");
      expect(get(style, "borderLeft", forced)).toBe("1px solid CanvasText");
    }),
);
