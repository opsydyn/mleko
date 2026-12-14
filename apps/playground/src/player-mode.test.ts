// @vitest-environment happy-dom
import { BrowserHost } from "effect/ui/html";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { PlayerMode, viewFromUrl } from "./player-mode";

it.effect("offers the demo beside the view switch and names what a click will do", () =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    const events: unknown[] = [];
    const root = yield* BrowserHost.mountEffect(
      PlayerMode,
      { mode: "Player", demo: "idle" },
      page,
      { onEmit: (event) => void events.push(event) },
    );
    const painted = Effect.promise(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );
    const demo = () => page.querySelector<HTMLButtonElement>("#demo")!;
    // The button shows an icon, and its name is what a click will do.
    const face = () => [
      demo().getAttribute("aria-label"),
      demo().querySelector("svg")?.getAttribute("data-icon"),
    ];
    expect(face()).toEqual(["Demo", "play"]);
    expect(demo().textContent).toBe("");
    demo().click();
    expect(events.splice(0)).toEqual([{ _tag: "Demo" }]);
    root.setProps({ mode: "DJ", demo: "loading" });
    yield* painted;
    expect(face()).toEqual(["Loading demo…", "play"]);
    root.setProps({ mode: "DJ", demo: "running" });
    yield* painted;
    expect(face()).toEqual(["Stop demo", "stop"]);
    expect(demo().dataset.demo).toBe("running");
    demo().click();
    expect(events.splice(0)).toEqual([{ _tag: "Demo" }]);
    // The demo button is not one of the three views.
    const views = [...page.querySelectorAll("button[aria-pressed]")].map((view) => [
      view.getAttribute("aria-label"),
      view.querySelector("svg")?.getAttribute("data-icon"),
      view.getAttribute("aria-pressed"),
    ]);
    expect(views).toEqual([
      ["Player", "screen", "false"],
      ["DJ", "turntable", "true"],
      ["Rack", "rack", "false"],
    ]);
    // Each view's button asks for that view.
    for (const [name, mode] of [
      ["Player", "Player"],
      ["DJ", "DJ"],
      ["Rack", "Rack"],
    ] as const) {
      page.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!.click();
      expect(events.splice(0)).toEqual([{ _tag: "View", mode }]);
    }
    // Every button says more on hover.
    for (const button of page.querySelectorAll("button"))
      expect(button.getAttribute("title")).toMatch(/\S/);
  }),
);

it("reads shareable views and falls back to the Player", () => {
  for (const [value, expected] of [
    ["DJ", "DJ"],
    ["dj", "DJ"],
    ["rack", "Rack"],
    ["player", "Player"],
    ["video", "Player"],
    ["demo", "Player"],
    ["", "Player"],
  ]) {
    expect(viewFromUrl(new URLSearchParams("mode=" + value))).toBe(expected);
  }
  expect(viewFromUrl(new URLSearchParams())).toBe("Player");
});
