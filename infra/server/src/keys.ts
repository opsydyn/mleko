import * as Domain from "@alchemy.run/domain";
import { DateTime, Effect, Option, Schema } from "effect";

import { type Actor, ListenerId, NotOwner, ownerOnly, Session } from "./actor.ts";

// The keys the owner has given out (docs/adr/0019-who-is-asking.md). A key is random
// text a listener or an app sends with each request. The model never holds one: it
// holds a key's id, which is the SHA-256 of the key, so nothing read from here can be
// sent back as a key.

/** A key's id: the SHA-256 of the key, in hex. */
export const KeyId = Schema.String.pipe(Schema.brand("KeyId"));

/** What is kept of one key. */
const Held = Schema.Struct({
  listener: ListenerId,
  /** When it was made, and when it was revoked if it has been: ISO 8601. */
  issued: Schema.String,
  revoked: Schema.optional(Schema.String),
});

const Ring = Schema.Struct({ keys: Schema.Record(Schema.String, Held) });
export type Ring = typeof Ring.Type;

export class KeyIssued extends Domain.Event("KeyIssued", {
  keyId: KeyId,
  listener: ListenerId,
  at: Schema.String,
}) {}
export class KeyRevoked extends Domain.Event("KeyRevoked", { keyId: KeyId, at: Schema.String }) {}

/** The key is already held, for another listener or revoked. */
export class KeyTaken extends Domain.Rejection("KeyTaken") {}
/** No key with that id was ever issued. */
export class NoSuchKey extends Domain.Rejection("NoSuchKey") {}

/** Let the key with this id act as a listener. Only the owner may. The same again changes nothing. */
export class IssueKey extends Domain.Command("IssueKey", {
  input: { keyId: KeyId, listener: ListenerId },
  events: [KeyIssued],
  rejects: [NotOwner, KeyTaken],
  middleware: [Session],
}) {}

/** Stop a key from acting as anyone, for good. Only the owner may. The same again changes nothing. */
export class RevokeKey extends Domain.Command("RevokeKey", {
  input: { keyId: KeyId },
  events: [KeyRevoked],
  rejects: [NotOwner, NoSuchKey],
  middleware: [Session],
}) {}

const KeyRingId = Schema.String.pipe(Schema.brand("KeyRingId"));
/** There is one ring: a server's keys are few, and all of them are read to check any one. */
export const ring = KeyRingId.make("keys");

/** Every key the owner has issued, revoked ones too, under one id. */
export class KeyRing extends Domain.Aggregate("KeyRing", {
  id: KeyRingId,
  state: Ring,
  initial: { keys: {} },
  commands: [IssueKey, RevokeKey],
  keyOf: () => ring,
  decide: {
    IssueKey: Effect.fn(function* ({ keys }, { keyId, listener }, { now }) {
      yield* ownerOnly;
      const held = keys[keyId];
      if (held === undefined)
        return [new KeyIssued({ keyId, listener, at: DateTime.formatIso(now) })];
      if (held.revoked !== undefined || held.listener !== listener) return yield* new KeyTaken();
      return [];
    }),
    RevokeKey: Effect.fn(function* ({ keys }, { keyId }, { now }) {
      yield* ownerOnly;
      const held = keys[keyId];
      if (held === undefined) return yield* new NoSuchKey();
      return held.revoked === undefined
        ? [new KeyRevoked({ keyId, at: DateTime.formatIso(now) })]
        : [];
    }),
  },
  evolve: {
    KeyIssued: ({ keys }, { keyId, listener, at }) => ({
      keys: { ...keys, [keyId]: { listener, issued: at } },
    }),
    KeyRevoked: ({ keys }, { keyId, at }) => {
      const held = keys[keyId];
      return held === undefined
        ? { keys }
        : { keys: { ...keys, [keyId]: { ...held, revoked: at } } };
    },
  },
}) {}

/**
 * Who a key's id makes its sender: the owner for the owner's key, a listener for a key on
 * the ring that has not been revoked, and nobody otherwise. The owner's key is never on
 * the ring, and an empty owner id matches nothing.
 */
export const actorFor = (
  keyId: string,
  ownerKeyId: string,
  { keys }: Ring,
): Option.Option<Actor> => {
  if (ownerKeyId !== "" && keyId === ownerKeyId) return Option.some({ _tag: "Owner" });
  const held = Object.hasOwn(keys, keyId) ? keys[keyId] : undefined;
  return held === undefined || held.revoked !== undefined
    ? Option.none()
    : Option.some({ _tag: "Listener", id: held.listener });
};
