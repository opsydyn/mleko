import { Effect, Layer, Option, Schema } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Command } from "effect/ui";

// Small choices kept between visits, such as the platter look or the theme, each a short
// string under its own key, in whatever `KeyValueStore` is provided. Storage that is
// missing, refuses or holds something else is never an error: a recall answers null, so
// the caller falls back to its default, and a keep answers whether storage took it.

const shelf = KeyValueStore.KeyValueStore.useSync((store) =>
  KeyValueStore.toSchemaStore(store, Schema.String),
);

// The choice kept under `key`, or null if there is none to read, from the store provided.
const recalledChoice = (key: string) =>
  Effect.flatMap(shelf, (store) =>
    store.get(key).pipe(
      Effect.map(Option.getOrNull),
      Effect.orElseSucceed(() => null),
    ),
  );
// Keeps `value` under `key` in the store provided, and says whether it took it.
const keptChoice = (key: string, value: string) =>
  Effect.flatMap(shelf, (store) =>
    store.set(key, value).pipe(Effect.match({ onSuccess: () => true, onFailure: () => false })),
  );
const plain = KeyValueStore.KeyValueStore.useSync((store) => store);
/** Text kept under `key` just as it was written, or null if there is none or it is unreadable. */
export const recalledText = (key: string) =>
  Effect.flatMap(plain, (store) =>
    store.get(key).pipe(
      Effect.map((text) => text ?? null),
      Effect.orElseSucceed(() => null),
    ),
  );
/** Keeps `text` under `key` just as it is, and says whether storage took it. */
export const keptText = (key: string, text: string) =>
  Effect.flatMap(plain, (store) =>
    store.set(key, text).pipe(Effect.match({ onSuccess: () => true, onFailure: () => false })),
  );
/** The browser's own storage. */
export const browserStore = KeyValueStore.layerStorage(() => globalThis.localStorage);

/** The choice kept under `key`, or null if there is none to read. */
export class RecallChoice extends Command.Service<RecallChoice>()("widmo/RecallChoice", {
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
export class KeepChoice extends Command.Service<KeepChoice>()("widmo/KeepChoice", {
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
