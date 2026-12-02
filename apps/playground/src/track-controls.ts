import { Context, Effect, Layer, Schema, Stream } from "effect";
import { Command } from "effect/ui";
import type { Track } from "@widmo/audio";

export const transportActions = Schema.Literals(["Pause", "Resume", "Step", "Reset"]);
export class MoveTransport extends Command.Service<MoveTransport>()("widmo/MoveTransport", {
  args: { action: transportActions },
  mode: "switch",
}) {}
export class LoadTrack extends Command.Service<LoadTrack>()("widmo/LoadTrack", {
  args: { file: Schema.instanceOf(File) },
  mode: "switch",
}) {}
export class TrackReports extends Context.Service<TrackReports, () => Track["reports"]>()(
  "widmo/TrackReports",
) {}

export const trackControlsLayer = (
  load: (file: File) => Effect.Effect<void>,
  move: (action: typeof transportActions.Type) => Effect.Effect<void>,
  current: () => Track | undefined,
) =>
  Layer.mergeAll(
    LoadTrack.toLayer(({ file }) => load(file)),
    MoveTransport.toLayer(({ action }) => move(action)),
    Layer.succeed(TrackReports, () => current()?.reports ?? Stream.empty),
  );
