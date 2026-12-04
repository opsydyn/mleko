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

/** The choice kept under `key`, or null if there is none to read. */
export class RecallChoice extends Command.Service<RecallChoice>()("widmo/RecallChoice", {
  args: { key: Schema.String },
  success: Schema.NullOr(Schema.String),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      shelf,
      (store) =>
        ({ key }: { readonly key: string }) =>
          store.get(key).pipe(
            Effect.map(Option.getOrNull),
            Effect.orElseSucceed(() => null),
          ),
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
      shelf,
      (store) =>
        ({ key, value }: { readonly key: string; readonly value: string }) =>
          store
            .set(key, value)
            .pipe(Effect.match({ onSuccess: () => true, onFailure: () => false })),
    ),
  );
}

/** Both commands, on whatever `KeyValueStore` is provided. */
export const layerChoices = Layer.mergeAll(RecallChoice.layer, KeepChoice.layer);
/** Both commands, on the browser's own storage. */
export const browserChoices = layerChoices.pipe(
  Layer.provide(KeyValueStore.layerStorage(() => globalThis.localStorage)),
);

/** `value` if it is one of `options`, else `fallback`. */
export const oneOf = <const A extends string>(
  options: ReadonlyArray<A>,
  value: string | null,
  fallback: A,
): A => options.find((option) => option === value) ?? fallback;
