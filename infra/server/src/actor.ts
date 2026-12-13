import * as Domain from "@alchemy.run/domain";
import { Effect, Schema } from "effect";
import { RpcMiddleware } from "effect/rpc";

// Who is asking (docs/adr/0019-who-is-asking.md). The model knows an actor, never the
// key, session or token that made one: the Worker turns whatever a caller sent into an
// actor at its door, and the model only ever sees the actor.

/** A listener's name on this server, as the owner gave it: what their stars will be filed under. */
export const ListenerId = Schema.String.pipe(Schema.brand("ListenerId"));

/** The owner, who may change the library and its keys, or a listener, who may read it. */
const Actor = Schema.Union([
  Schema.TaggedStruct("Owner", {}),
  Schema.TaggedStruct("Listener", { id: ListenerId }),
]);
export type Actor = typeof Actor.Type;

export const owner: Actor = { _tag: "Owner" };
export const listener = (id: string): Actor => ({ _tag: "Listener", id: ListenerId.make(id) });

/** The actor a request is from. It travels with a command to wherever the command is decided. */
export class CurrentActor extends Domain.RequestContext<CurrentActor>()(
  "Library/CurrentActor",
  Actor,
) {}

/** Nothing a caller sent says who they are. */
class Unauthorized extends Schema.TaggedError<Unauthorized>()("Unauthorized", {}) {}

/**
 * What says a command or query is only for a known actor. The Worker has already found
 * the actor by the time the model is asked, so it provides one that trusts it; a caller
 * with none cannot compile.
 */
export class Session extends RpcMiddleware.Service<Session, { provides: CurrentActor }>()(
  "Library/Session",
  { error: Unauthorized },
) {}

/** The actor is known, and is not the owner. */
export class NotOwner extends Domain.Rejection("NotOwner") {}

/** Passes for the owner alone. */
export const ownerOnly = Effect.gen(function* () {
  const actor = yield* CurrentActor;
  if (actor._tag !== "Owner") return yield* new NotOwner();
});
