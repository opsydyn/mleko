import type { SourceFormat } from "@mleko/audio";
import type { Annunciator } from "@opsydyn/effect-knobs";

// The path a track takes to the speakers, as the Player's display says it
// (docs/adr/0033-audio-at-the-devices-rate.md, step 4): the file's own rate and depth, and
// whether it reaches the output device as it is or resampled to the device's rate.

/** A rate in kilohertz, as few places as it needs: 44.1, 48, 88.2, 96. */
const kilohertz = (rate: number) => `${Number((rate / 1000).toFixed(1))}`;

/** What the display shows of a track's path: its annunciators, and what they say in words. */
export interface SignalPath {
  readonly label: string;
  readonly items: ReadonlyArray<Annunciator>;
}

/** Before a track is loaded: the annunciators' places, none of them lit. */
export const noPath: SignalPath = {
  label: "Signal path: no track",
  items: [
    { text: "--k", lit: false },
    { text: "--bit", lit: false },
    { text: "DIRECT", lit: false },
  ],
};

/**
 * The path of a track whose file says `source`, played on a device at `device` Hz. The
 * file's rate and depth are lit as annunciators: an MP3 has no depth of its own, so its codec
 * is lit in that place. A file at the device's rate is played as it is, and "DIRECT" is
 * lit; any other is resampled once, and the display says to which rate. A file whose
 * head could not be read says only the rate it plays at.
 */
export function signalPath(source: SourceFormat | undefined, device: number): SignalPath {
  const to = kilohertz(device);
  if (source === undefined)
    return {
      label: `Signal path: played at ${to} kHz`,
      items: [
        { text: "--k", lit: false },
        { text: "--bit", lit: false },
        { text: `→${to}k`, lit: true },
      ],
    };
  const from = kilohertz(source.sampleRate);
  const depth =
    source.bitsPerSample === undefined
      ? { text: source.codec.toUpperCase(), said: source.codec.toUpperCase() }
      : { text: `${source.bitsPerSample}bit`, said: `${source.bitsPerSample}-bit` };
  const direct = source.sampleRate === device;
  return {
    label: `Signal path: ${from} kHz, ${depth.said}, ${direct ? "played as is" : `resampled to ${to} kHz`}`,
    items: [
      { text: `${from}k`, lit: true },
      { text: depth.text, lit: true },
      direct ? { text: "DIRECT", lit: true } : { text: `→${to}k`, lit: true },
    ],
  };
}
