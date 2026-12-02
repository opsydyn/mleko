import { expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";

import {
  Bindings,
  KeepBindings,
  layerMidiMemory,
  RecallBindings,
  recalled,
} from "./midi-memory.ts";
import { arm, emptyRouter } from "./midi.ts";

// Web storage as a browser gives it, kept in a map.
const shelf = (kept = new Map<string, string>()): Storage => ({
  get length() {
    return kept.size;
  },
  clear: () => kept.clear(),
  getItem: (key) => kept.get(key) ?? null,
  key: (index) => [...kept.keys()][index] ?? null,
  removeItem: (key) => void kept.delete(key),
  setItem: (key, value) => void kept.set(key, value),
});
const refuses = (): never => {
  throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
};
// Storage that is there but will not work, as when it is full or switched off.
const broken: Storage = {
  length: 0,
  clear: refuses,
  getItem: refuses,
  key: refuses,
  removeItem: refuses,
  setItem: refuses,
};
const on = (storage: Storage) =>
  layerMidiMemory.pipe(Layer.provide(KeyValueStore.layerStorage(() => storage)));
// The bodies here use none of the framework services a command is allowed, so a test
// can run them bare.
const recall = (key: string) =>
  RecallBindings.use((run) => run({ key })) as Effect.Effect<Bindings, never, RecallBindings>;
const keep = (key: string, bindings: Bindings) =>
  KeepBindings.use((run) => run({ key, bindings })) as Effect.Effect<boolean, never, KeepBindings>;

it.effect("recalls nothing where nothing was kept", () =>
  Effect.gen(function* () {
    expect(yield* recall("deck")).toEqual({});
  }).pipe(Effect.provide(on(shelf()))),
);

it.effect("recalls what was kept under the same key, and only that key", () =>
  Effect.gen(function* () {
    expect(yield* keep("deck", { "cc:0:7": "A.level" })).toBe(true);
    yield* keep("player", { "cc:1:20": "volume" });
    expect(yield* recall("deck")).toEqual({ "cc:0:7": "A.level" });
    expect(yield* recall("player")).toEqual({ "cc:1:20": "volume" });
    yield* keep("deck", {});
    expect(yield* recall("deck")).toEqual({});
  }).pipe(Effect.provide(on(shelf()))),
);

it.effect("keeps it in the storage it was given, so a later visit finds it", () => {
  const kept = new Map<string, string>();
  const visit = <A>(work: Effect.Effect<A, never, KeepBindings | RecallBindings>) =>
    work.pipe(Effect.provide(on(shelf(kept))));
  return Effect.gen(function* () {
    yield* visit(keep("deck", { "cc:0:7": "A.level" }));
    expect(kept.size).toBe(1);
    expect(yield* visit(recall("deck"))).toEqual({ "cc:0:7": "A.level" });
  });
});

it.effect("recalls nothing from a value it did not write", () => {
  const kept = new Map<string, string>();
  const memory = on(shelf(kept));
  const taught = keep("deck", { "cc:0:7": "A.level" }).pipe(Effect.provide(memory));
  const found = recall("deck").pipe(Effect.provide(memory));
  return Effect.gen(function* () {
    yield* taught;
    const [where] = [...kept.keys()];
    kept.set(where!, "{not json");
    expect(yield* found).toEqual({});
    kept.set(where!, JSON.stringify({ "cc:0:7": 7 }));
    expect(yield* found).toEqual({});
    kept.set(where!, JSON.stringify({ "cc:0:7": "A.level" }));
    expect(yield* found).toEqual({ "cc:0:7": "A.level" });
  });
});

it.effect("says the bindings were not kept when storage will not work, and recalls nothing", () =>
  Effect.gen(function* () {
    expect(yield* keep("deck", { "cc:0:7": "A.level" })).toBe(false);
    expect(yield* recall("deck")).toEqual({});
  }).pipe(Effect.provide(on(broken))),
);

it.effect.prop("recalls any bindings exactly as kept", { bindings: Bindings }, ({ bindings }) =>
  Effect.gen(function* () {
    yield* keep("deck", bindings);
    expect(yield* recall("deck")).toEqual(bindings);
  }).pipe(Effect.provide(on(shelf()))),
);

it("puts recalled bindings back without undoing what was taught since", () => {
  const taught = { ...arm(emptyRouter, "gain"), bindings: { "cc:0:7": "A.gain" } };
  const next = recalled(taught, { "cc:0:7": "A.level", "cc:0:8": "B.level" });
  expect(next.bindings).toEqual({ "cc:0:7": "A.gain", "cc:0:8": "B.level" });
  expect(next.armed).toBe("gain");
  expect(next.hands).toEqual({});
});
