import { Effect, Layer, Option, Schema } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Command } from "effect/ui";

import type { Router } from "./midi.ts";

// What a controller was taught, kept between visits. Storage is a `KeyValueStore`, so
// the caller chooses where: `KeyValueStore.layerStorage(() => localStorage)` in a browser.
// Storage that is missing, full or holding something else is never an error to the user:
// they start with nothing taught, as on a first visit.

/** Which controller moves which control, as a `Router` holds it. */
export const Bindings = Schema.Record(Schema.String, Schema.String);
export type Bindings = (typeof Bindings)["Type"];

const none: Bindings = {};
const shelf = KeyValueStore.KeyValueStore.useSync((store) =>
  KeyValueStore.toSchemaStore(store, Bindings),
);

/** Reads back the bindings kept under `key`, or none. */
export class RecallBindings extends Command.Service<RecallBindings>()(
  "effect-knobs/RecallBindings",
  { args: { key: Schema.String }, success: Bindings },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      shelf,
      (store) =>
        ({ key }: { readonly key: string }) =>
          store.get(key).pipe(
            Effect.map(Option.getOrElse(() => none)),
            Effect.orElseSucceed(() => none),
          ),
    ),
  );
}

/** Keeps `bindings` under `key`, and says whether storage took them. */
export class KeepBindings extends Command.Service<KeepBindings>()("effect-knobs/KeepBindings", {
  args: { key: Schema.String, bindings: Bindings },
  success: Schema.Boolean,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      shelf,
      (store) =>
        ({ key, bindings }: { readonly key: string; readonly bindings: Bindings }) =>
          store
            .set(key, bindings)
            .pipe(Effect.match({ onSuccess: () => true, onFailure: () => false })),
    ),
  );
}

/** Both commands, on whatever `KeyValueStore` is provided. */
export const layerMidiMemory = Layer.mergeAll(RecallBindings.layer, KeepBindings.layer);

/**
 * `router` with recalled bindings put back. Anything taught since the page opened wins,
 * and every control still waits for its hardware to reach it.
 */
export const recalled = (router: Router, bindings: Bindings): Router => ({
  ...router,
  bindings: { ...bindings, ...router.bindings },
});
