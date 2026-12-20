import { Context, Effect, Layer, Schema, Stream } from "effect";
import { Command } from "effect/ui";
import type { Track } from "@mleko/audio";

export const transportActions = Schema.Literals(["Pause", "Resume", "Step", "Reset"]);
export class MoveTransport extends Command.Service<MoveTransport>()("mleko/MoveTransport", {
  args: { action: transportActions },
  mode: "switch",
}) {}
export class LoadTrack extends Command.Service<LoadTrack>()("mleko/LoadTrack", {
  args: { file: Schema.instanceOf(File) },
  mode: "switch",
}) {}
/** Where the needle is in the track on the deck, in seconds: nothing loaded is the start. */
export class TrackPlace extends Command.Service<TrackPlace>()("mleko/TrackPlace", {
  success: Schema.Number,
  mode: "switch",
}) {}
export class TrackReports extends Context.Service<TrackReports, () => Track["reports"]>()(
  "mleko/TrackReports",
) {}

export const trackControlsLayer = (
  load: (file: File) => Effect.Effect<void>,
  move: (action: typeof transportActions.Type) => Effect.Effect<void>,
  current: () => Track | undefined,
) =>
  Layer.mergeAll(
    LoadTrack.toLayer(({ file }) => load(file)),
    MoveTransport.toLayer(({ action }) => move(action)),
    TrackPlace.toLayer(() => Effect.sync(() => current()?.position() ?? 0)),
    Layer.succeed(TrackReports, () => current()?.reports ?? Stream.empty),
  );
