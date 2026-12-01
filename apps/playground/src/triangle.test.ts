import { Story } from "@effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { Triangle, Messages } from "./triangle";

it.effect("toggles the triangle through a component message", () =>
  Effect.gen(function* () {
    const story = yield* Story.make(Triangle, {});
    expect(story.model.visible).toBe(true);
    story.send(Messages.Toggle());
    expect(story.model.visible).toBe(false);
  }),
);

it.effect("changes the palette while keeping the mesh visible", () =>
  Effect.gen(function* () {
    const story = yield* Story.make(Triangle, {});
    story.send(Messages.Recolour());
    expect(story.model).toEqual({ visible: true, amber: true });
  }),
);
