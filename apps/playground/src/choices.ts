import { Effect, Layer, Option, Schema } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Command } from "effect/ui";

// Small choices kept between visits, such as the platter look or the theme, each a short
// string under its own key, in whatever `KeyValueStore` is provided. Storage that is
// missing, refuses or holds something else is never an error: a recall answers null, so
// the caller falls back to its default, and a keep answers whether storage took it.

// Read older sessions in place. A new value, including a reset rack, takes
// precedence. Never duplicate large saved presets or modify the previous keys.
const read = Effect.fnUntraced(function* (key: string) {
  const store = yield* KeyValueStore.KeyValueStore;
  const value = yield* store.get(key);
  if (value !== undefined || !key.startsWith("mleko/")) return value;
  return yield* store.get(key.replace(/^mleko\//, "widmo/"));
});

/** Text kept under `key` just as it was written, or null if there is none or it is unreadable. */
export const recalledText = (key: string) =>
  read(key).pipe(
    Effect.map((text) => text ?? null),
    Effect.orElseSucceed(() => null),
  );

const shelf = KeyValueStore.KeyValueStore.useSync((store) =>
  KeyValueStore.toSchemaStore(store, Schema.String),
);

// The choice kept under `key`, or null if there is none to read, from the store provided.
const decodeChoice = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.String));
const recalledChoice = (key: string) =>
  recalledText(key).pipe(Effect.map((text) => Option.getOrNull(decodeChoice(text))));
// Keeps `value` under `key` in the store provided, and says whether it took it.
const keptChoice = (key: string, value: string) =>
  Effect.flatMap(shelf, (store) =>
    store.set(key, value).pipe(Effect.match({ onSuccess: () => true, onFailure: () => false })),
  );
const plain = KeyValueStore.KeyValueStore.useSync((store) => store);
/** Keeps `text` under `key` just as it is, and says whether storage took it. */
export const keptText = (key: string, text: string) =>
  Effect.flatMap(plain, (store) =>
    store.set(key, text).pipe(Effect.match({ onSuccess: () => true, onFailure: () => false })),
  );
/** The browser's own storage. */
export const browserStore = KeyValueStore.layerStorage(() => globalThis.localStorage);

/** The choice kept under `key`, or null if there is none to read. */
export class RecallChoice extends Command.Service<RecallChoice>()("mleko/RecallChoice", {
  args: { key: Schema.String },
  success: Schema.NullOr(Schema.String),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      KeyValueStore.KeyValueStore.useSync((store) => store),
      (store) =>
        ({ key }: { readonly key: string }) =>
          recalledChoice(key).pipe(Effect.provideService(KeyValueStore.KeyValueStore, store)),
    ),
  );
}

/** Keeps `value` under `key`, and says whether storage took it. */
export class KeepChoice extends Command.Service<KeepChoice>()("mleko/KeepChoice", {
  args: { key: Schema.String, value: Schema.String },
  success: Schema.Boolean,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      KeyValueStore.KeyValueStore.useSync((store) => store),
      (store) =>
        ({ key, value }: { readonly key: string; readonly value: string }) =>
          keptChoice(key, value).pipe(Effect.provideService(KeyValueStore.KeyValueStore, store)),
    ),
  );
}

/** Both commands, on whatever `KeyValueStore` is provided. */
export const layerChoices = Layer.mergeAll(RecallChoice.layer, KeepChoice.layer);
/** Both commands, on the browser's own storage. */
export const browserChoices = layerChoices.pipe(Layer.provide(browserStore));

/** `value` if it is one of `options`, else `fallback`. */
export const oneOf = <const A extends string>(
  options: ReadonlyArray<A>,
  value: string | null,
  fallback: A,
): A => options.find((option) => option === value) ?? fallback;
