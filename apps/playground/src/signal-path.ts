import type { SourceFormat } from "@mleko/audio";
import type { Annunciator } from "@opsydyn/effect-knobs";

// The path a track takes to the speakers, as the Player's display says it
// (docs/adr/0033-audio-at-the-devices-rate.md, step 4): the file's own rate and depth, and
// whether it reaches the output device as it is or resampled to the device's rate.

/** A rate in kilohertz, as few places as it needs: 44.1, 48, 88.2, 96. */
const kilohertz = (rate: number) => `${Number((rate / 1000).toFixed(1))}`;

/** What the display shows of a track's path: its annunciators, and what they say in words. */
interface SignalPath {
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
    { text: "OUT", lit: false },
  ],
};

/**
 * A deck's path, and whether it waits at a place sought past what has come for the audio to
 * reach it (docs/adr/0032-listening-like-a-streaming-service.md): "WAIT" is lit, and said.
 * It keeps its place unlit otherwise, so the display keeps its shape.
 */
export const waitingOn = (path: SignalPath, waiting: boolean): SignalPath => ({
  label: waiting ? `${path.label}, waiting for the audio` : path.label,
  items: [...path.items, { text: "WAIT", lit: waiting }],
});

/**
 * The path of a track whose file says `source`, played by the Player at `played` Hz, out
 * of a device now at `device` Hz. The file's rate and depth are lit as annunciators: an MP3
 * has no depth of its own, so its codec is lit in that place. A file at the Player's rate
 * is played as it is; any other is resampled once, and the display says to which rate.
 * "DIRECT" is lit only where nothing resamples it on the way out. Where the device has
 * changed to another rate since the Player opened its audio, the browser resamples
 * everything to it, and "OUT" is lit with the device's rate. A file whose head could not
 * be read says only the rate it plays at.
 */
export function signalPath(
  source: SourceFormat | undefined,
  played: number,
  device = played,
): SignalPath {
  const to = kilohertz(played);
  const out = kilohertz(device);
  const resampledOut = device !== played;
  const outItem = resampledOut ? { text: `OUT ${out}k`, lit: true } : { text: "OUT", lit: false };
  const byBrowser = resampledOut ? `, resampled by the browser to ${out} kHz` : "";
  if (source === undefined)
    return {
      label: `Signal path: played at ${to} kHz${byBrowser}`,
      items: [
        { text: "--k", lit: false },
        { text: "--bit", lit: false },
        { text: `→${to}k`, lit: true },
        outItem,
      ],
    };
  const from = kilohertz(source.sampleRate);
  const depth =
    source.bitsPerSample === undefined
      ? { text: source.codec.toUpperCase(), said: source.codec.toUpperCase() }
      : { text: `${source.bitsPerSample}bit`, said: `${source.bitsPerSample}-bit` };
  const asIs = source.sampleRate === played;
  const way = asIs
    ? resampledOut
      ? `played at ${to} kHz${byBrowser}`
      : "played as is"
    : `resampled to ${to} kHz${resampledOut ? `, then by the browser to ${out} kHz` : ""}`;
  return {
    label: `Signal path: ${from} kHz, ${depth.said}, ${way}`,
    items: [
      { text: `${from}k`, lit: true },
      { text: depth.text, lit: true },
      asIs ? { text: "DIRECT", lit: !resampledOut } : { text: `→${to}k`, lit: true },
      outItem,
    ],
  };
}

/**
 * A deck's path, for whatever rate the output device has come to run at, or the Player's
 * own where it has not changed.
 */
export type PathOf = (device: number | undefined) => SignalPath;
