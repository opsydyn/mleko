// @vitest-environment happy-dom
import { BrowserHost } from "effect/ui/html";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { PlayerMode } from "./player-mode";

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
    expect(demo().textContent).toBe("Demo");
    demo().click();
    expect(events.splice(0)).toEqual([{ _tag: "Demo" }]);
    root.setProps({ mode: "DJ", demo: "loading" });
    yield* painted;
    expect(demo().textContent).toBe("Loading demo…");
    root.setProps({ mode: "DJ", demo: "running" });
    yield* painted;
    expect(demo().textContent).toBe("Stop demo");
    expect(demo().dataset.demo).toBe("running");
    demo().click();
    expect(events.splice(0)).toEqual([{ _tag: "Demo" }]);
    // The demo button is not one of the two views.
    expect(page.querySelectorAll("button[aria-pressed]").length).toBe(2);
  }),
);
