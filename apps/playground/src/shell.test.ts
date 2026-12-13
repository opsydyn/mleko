// @vitest-environment happy-dom
import { BrowserHost } from "effect/ui/html";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { Effect, identity } from "effect";
import { RecallChoice } from "./choices";
import { Shell } from "./shell";
import { keptIn, refusing, storage } from "./test-storage";

// happy-dom lacks the CSS cascade layers used by the status line and drop hint.
// Playwright exercises them in Chromium.
vi.mock("@pleat/ui", () => ({ css: () => identity }));

const painted = Effect.promise(
  () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
);
// A page mounted on `store`: its theme, its switch, and the themes it reported.
const mountPage = (store: Storage) =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    const reported: string[] = [];
    const onEmit = (event: { _tag: string; skin?: string }) => {
      if (event._tag === "Skinned" && event.skin) reported.push(event.skin);
    };
    const mount = BrowserHost.mountEffect(Shell, { triangle: false, acceptsPresets: false }, page, {
      onEmit,
    });
    yield* mount.pipe(Effect.provide(keptIn(store)));
    yield* painted;
    const toggle = () => page.querySelector<HTMLButtonElement>("#skin-toggle")!;
    const skin = () => page.querySelector("main")!.dataset.skin;
    const click = () =>
      Effect.gen(function* () {
        toggle().click();
        yield* painted;
      });
    return { toggle, skin, click, reported };
  });

it.effect("switches the theme from the wordmark and keeps it for the next visit", () =>
  Effect.gen(function* () {
    const store = storage();
    const first = yield* mountPage(store);
    expect(first.skin()).toBe("Standard");
    expect(first.toggle().getAttribute("aria-pressed")).toBe("false");
    expect(first.toggle().getAttribute("aria-label")).toBe("Mleko theme");
    expect(first.toggle().querySelector("img")!.alt).toBe("Mleko");
    yield* first.click();
    expect(first.skin()).toBe("Mleko");
    expect(first.toggle().getAttribute("aria-pressed")).toBe("true");
    expect(first.reported).toEqual(["Standard", "Mleko"]);
    const next = yield* mountPage(store);
    expect(next.skin()).toBe("Mleko");
    // The page is told the kept theme on arrival, so the Player can dress for it.
    expect(next.reported).toEqual(["Mleko"]);
    yield* next.click();
    expect(next.skin()).toBe("Standard");
    expect((yield* mountPage(store)).skin()).toBe("Standard");
  }),
);

it.effect("starts Standard on anything else, and says when the theme will not last", () =>
  Effect.gen(function* () {
    for (const junk of ["Gold", '"Gold"', "not json"])
      expect((yield* mountPage(storage({ "mleko/skin": junk }))).skin()).toBe("Standard");
    const page = yield* mountPage(refusing);
    expect(page.toggle().title).toBe("Mleko theme");
    yield* page.click();
    expect(page.skin()).toBe("Mleko");
    expect(page.toggle().title).toBe("Mleko theme · this visit only");
  }),
);

it.effect("offers a keyboard-accessible repair only while a copy is available", () =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    const events: string[] = [];
    const props: { triangle: boolean; acceptsPresets: boolean; repairLabel?: string } = {
      triangle: false,
      acceptsPresets: true,
    };
    const shell = yield* BrowserHost.mountEffect(Shell, props, page, {
      onEmit: (event) => {
        events.push(event._tag);
      },
    }).pipe(Effect.provide(keptIn(storage())));
    shell.setProps({ ...props, repairLabel: "Load repaired copy" });
    yield* painted;
    const button = page.querySelector<HTMLButtonElement>("footer button")!;
    expect(button.type).toBe("button");
    expect(button.textContent).toBe("Load repaired copy");
    button.click();
    yield* painted;
    expect(events.filter((tag) => tag === "Repair")).toEqual(["Repair"]);
    shell.setProps(props);
    yield* painted;
    expect(page.querySelector("footer button")).toBeNull();
  }),
);

it.effect(
  "leaves a drop on the DJ desk or the Player to their own slots, and takes one anywhere else",
  () =>
    Effect.gen(function* () {
      const milk = new File(["[preset00]"], "drop.milk");
      const s = yield* HtmlScene.make(Shell, { triangle: false, acceptsPresets: true });
      s.resolve(RecallChoice, null)
        .emitted({ _tag: "Skinned", skin: "Standard" })
        // Over the desk, a file is the desk's: its slots say which deck takes it.
        .drop(Locator.attr("id", "dj-desk"), { files: [milk] })
        .expectIgnored()
        // Over the Player, the Player's own slots and panel take it.
        .drop(Locator.attr("id", "controls"), { files: [milk] })
        .expectIgnored()
        .drop(Locator.tag("canvas"), { files: [milk] })
        .emitted({ _tag: "Drop", files: [milk] });
    }),
);

it.effect("uses a legacy theme until a new choice is saved", () =>
  Effect.gen(function* () {
    const store = storage({ "widmo/skin": '"Mleko"' });
    const page = yield* mountPage(store);
    expect(page.skin()).toBe("Mleko");
    yield* page.click();
    expect(store.getItem("mleko/skin")).toBe('"Standard"');
    expect((yield* mountPage(store)).skin()).toBe("Standard");
  }),
);
