import { Option, Schema } from "effect";

// What a patch point carries, which other points it may be joined to, and the colour of the
// cable that carries it.

/**
 * What a port carries. Audio and control signals are both voltages, and patch into each
 * other freely, as on hardware; a picture goes only where a picture is taken.
 */
export const SignalKind = Schema.Literals(["Audio", "Control", "Picture"]);
export type SignalKind = typeof SignalKind.Type;

/** What a kind of signal travels as: a voltage, or a picture. */
export type SignalFamily = "Voltage" | "Picture";
const families: Readonly<Record<SignalKind, SignalFamily>> = {
  Audio: "Voltage",
  Control: "Voltage",
  Picture: "Picture",
};
export const familyOf = (kind: SignalKind) => families[kind];

/** Whether a cable from a port of one kind may go into a port of the other. */
export const joinable = (one: SignalKind, other: SignalKind) => families[one] === families[other];

/**
 * The colour of a cable for each kind, where the caller gives it none: audio in matte black
 * PVC, as most patch cables are; control in blue; a picture in yellow, as composite video
 * leads are, so a picture cable is never taken for audio.
 */
export const signalColours: Readonly<Record<SignalKind, string>> = {
  Audio: "#1d1e21",
  Control: "#2f6bc4",
  Picture: "#e2b428",
};

/** The kind a port given as a `data-kind` attribute carries: audio, if it says nothing else. */
export const kindNamed = (name: string | undefined): SignalKind =>
  Option.getOrElse(Option.liftPredicate(name, Schema.is(SignalKind)), () => "Audio" as const);
