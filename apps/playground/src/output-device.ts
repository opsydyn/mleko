import { Effect, Stream } from "effect";

// The output device the Player's audio leaves by, as it changes during a session
// (docs/adr/0033-audio-at-the-devices-rate.md). The Player opens its audio once, at the
// device's rate then. Where headphones or an interface at another rate take over, the
// browser resamples everything to it, and the Player's display should say so.

/**
 * The rate the default output device runs at now: a context made only to ask, and closed.
 * A context opened without a rate is given the device's, as the Player's own was.
 */
const outputRate = Effect.promise(async () => {
  const asking = new AudioContext();
  const rate = asking.sampleRate;
  await asking.close();
  return rate;
});

/**
 * The default output device's rate each time the devices change, such as headphones
 * plugged in. A page with no access to the devices, as an insecure one, hears of none.
 */
export const outputRates: Stream.Stream<number> =
  typeof navigator === "undefined" || navigator.mediaDevices === undefined
    ? Stream.empty
    : Stream.fromEventListener(navigator.mediaDevices, "devicechange").pipe(
        Stream.mapEffect(() => outputRate),
      );
