# Audio at the device's own rate

Accepted, 17 December 2026. All five steps are built, the display of the path the last of them, and what they found is below. It revises the 48 kHz clock that [ADR 0002](0002-local-files.md) set and [ADR 0004](0004-platter-playback.md) kept, for what the listener hears. The picture keeps its 48 kHz input. It builds on ADR 0004's audiophile requirement: a track at 1× plays its decoded samples exactly, with nothing in the way when the filter is off.

## Context

Our own server keeps a track's file exactly as it was imported, and sends it back unchanged. A FLAC reaches the Player bit for bit. What the listener hears is then decided in the browser, and there the Player resamples every track at least once:

- **The Player runs its audio at 48 kHz.** It opens its `AudioContext` at 48 kHz ([first-light.ts](../../apps/playground/src/first-light.ts)). A deck refuses any other rate ([local-track.ts](../../packages/audio/src/local-track.ts)), and so does the DJ mixer ([dj-mixer.ts](../../packages/audio/src/dj-mixer.ts)).
- **The browser decodes a file to the context's rate.** `decodeAudioData` resamples to it, by the Web Audio specification. A CD-rate file at 44.1 kHz becomes 48 kHz audio before the deck sees it. A 96 kHz file is brought down to 48 kHz, and loses all it holds above 24 kHz.
- **The output device runs at a rate of its own.** On the machine this was written on, an Apple M4 Pro on macOS 26.6.2, an `AudioContext` left to choose runs at 44.1 kHz, the device's rate. Chrome resamples the Player's 48 kHz to it.

So a CD-rate FLAC, on that machine, is resampled from 44.1 to 48 kHz and back to 44.1 kHz on its way out. Both steps are the browser's, and neither is needed. The file and the device agreed from the start.

**What 48 kHz buys.** One rate for both decks, so the DJ mixer adds them sample for sample. And the picture's input: ADR 0001 feeds MilkDrop 800 stereo frames a tick at 48 kHz, and verifies the picture against projectM at that rate. ADR 0004 feeds it from the samples leaving the fader.

**What is already exact.** At 1× the platter copies decoded samples straight through (ADR 0004). A gain of 1 and a filter switched off change nothing. Thirty-two-bit floats hold a 24-bit sample exactly. Inside the Player, the only losses are the two resamplings.

**What the browser cannot do.** A page cannot choose the device's rate, take the device for itself (exclusive mode), or step around the system's mixer. Those are the system's settings. On a Mac, Audio MIDI Setup sets the rate.

**Slice 4a of [ADR 0032](0032-listening-like-a-streaming-service.md) adds a third resampling.** WebCodecs' `AudioDecoder` gives samples at the file's own rate, not the context's. Its design appends decoded pieces to the deck as they come, and the deck takes only 48 kHz. So 4a must resample each piece, a piece at a time, without a seam: a resampler of the Player's own. That design left this out. It is needed whatever is decided here, unless file and context agree.

## Decision

**The Player runs its audio at the output device's own rate.** It opens its `AudioContext` without a rate, and the browser gives it the device's. The 48 kHz checks in the deck and the mixer become checks that a track matches its context.

**A track whose rate matches the device's is played untouched.** At 1×, with the filter off and the faders at unity, its samples reach the browser's output as they are in the file. On a 44.1 kHz device, every CD-rate file plays that way.

**A track at another rate is resampled once, to the device's rate.**

- A file in hand is decoded by `decodeAudioData` into the context, which resamples it, as today.
- A track decoded as it arrives (ADR 0032, 4a) goes through the Player's own streaming resampler. It is a windowed-sinc resampler, kept in step across pieces, and tested against `decodeAudioData`'s output for quality, not for equal samples.
- It happens once, where today it can happen twice.

**The picture keeps 48 kHz.** The 800-sample window MilkDrop reads is taken from the output, as ADR 0004 says, and resampled to 48 kHz for the picture alone where the device runs at another rate. The picture's quality does not hang on that resampler, and its verification against projectM stays at 48 kHz.

**The Player shows the path.** The deck's display says the file's rate and depth, and the rate it plays at: "44.1 kHz · 16-bit · played as is", or "96 kHz · 24-bit → 48 kHz". A listener who wants a 96 kHz file played at 96 kHz can see why it is not, and set the device's rate in the system.

**The context's rate is read once, when the Player first makes sound.** A device changed mid-session, such as headphones plugged in, is resampled by the browser until the Player is reloaded. Making a new context then would stop both decks. It waits for a measured need. Since 19 December 2026 the display says when it happens: see "A device changed mid-session" below.

## How it is built, in order

1. **A test that what leaves the deck is the file's samples.** A CD-rate FLAC fixture is played at 1×, through the deck and the mixer with the filter off, in a context at the file's rate. The samples reaching the destination are compared with the decoded file's, and must be equal. It runs before any change, at today's 48 kHz, with a fixture at 48 kHz, so that it starts by passing.
2. **Every 48 kHz check becomes a check that rates match.** The test runs again at 44.1 kHz, and the deck, the mixer, the tempo and beat analysis and the platter's spin take the context's rate. Most of these already take a `sampleRate`. The check in `local-track.ts` and the one in `dj-mixer.ts` are the two that refuse.
3. **The picture's window is resampled to 48 kHz** where the context runs at another rate. ADR 0001's projectM comparison and the picture's own browser checks stay green.
4. **The path is shown on the deck's display,** by an effect-knobs component. Done, 19 December 2026: see below.
5. **The streaming resampler,** with ADR 0032's slice 4a, which needs it. Done, 18 December 2026: see below.

## The first test, 17 December 2026

[`sample-exact.spec.ts`](../../apps/playground/browser/sample-exact.spec.ts) plays a 48 kHz, 16-bit FLAC from a deck, through the DJ mixer as the Player leaves it, to the destination of a 48 kHz offline context, and reads every sample. The harness is [`verification/fidelity/offline-chain.ts`](../../verification/fidelity/offline-chain.ts). It passes at today's 48 kHz, before any change.

- **Decoding at the file's own rate loses nothing.** Chrome turns a negative 16-bit sample into the whole number times 1/32768, and a positive one into the whole number times 1/32767, in 32-bit floats. Each float names its whole number exactly. Every sample of the fixture decodes that way.
- **A 44.1 kHz file in today's 48 kHz context does not.** Its decoded samples are no longer 16-bit ones on either channel. The test holds that as today's loss, and step 2 turns it round.
- **Started at once, every sample is the file's own but the first 63.** The worklet bridges a start or a seek from the last sample it played over 64 samples (1.33 ms), so that it does not click. That is by design, and the test says so.
- **Started by Play, every sample is the file's own once the motor has locked on,** about 0.36 s into the track. Before that the motor is spinning up, which is the deck's intended sound.
- **The mixer, as the Player leaves it, changes nothing.** Deck A at its default settings came out exact, as `dj-audio.spec.ts` already showed for the mixer alone.
- **After the file ends, the output is silent.**

The test fails when it should: with the deck's copy made one part in a million quieter, both playback tests failed. The crossfader and EQ away from their resting places are the DJ desk's, and are not tested here.

## Steps 2 and 3, 18 December 2026

- **The Player opens its audio without a rate,** so the browser gives it the device's. The deck refuses only a track at another rate than its context. The DJ mixer takes any rate. The Player's `decoded` milestone now gives the track's rate.
- **The picture's window is resampled to its 800 frames at 48 kHz.** At another rate, the newest 16.7 ms of sound, 735 samples at 44.1 kHz, is drawn evenly as 800 frames, each between its two nearest samples. At 48 kHz the samples are copied as before. The line input and the bass meter read the same window.
- **The sample-exact test runs at 44.1 kHz too,** and a CD-rate file reaches its own context's output as its own samples, started either way. A file at another rate than its context is still resampled, and the test keeps that as the reason for this record.
- **A browser test checks the Player's own rate.** On the machine above, a picked 44.1 kHz FLAC decodes at 44.1 kHz. With the Player forced back to 48 kHz it failed, as it should. On a device that runs at 48 kHz this check cannot tell the two apart.
- **The picture's browser checks and its projectM comparison pass at 44.1 kHz,** since the whole browser suite ran at this machine's 44.1 kHz.

**Found on the way:** the beat tracker is a twentieth of a percent less exact than one test assumed. It reads a 120 BPM click at 44.1 kHz as 120.06, because a beat is 200.45 of its 2.5 ms frames there, and at 48 kHz exactly 200, which had hidden this. Real tracks are no rounder at 48 kHz. The DJ test that doubles a tempo now allows for the display's rounding.

## Step 4, the path on the display, 19 December 2026

- **The library's `Lcd` takes annunciators.** These are words printed on a display's glass, lit or not, as a CD player's display says "24bit" or "DIRECT". They sit in a row under the readouts, lit in the segments' ink, or as the faint print an unlit one still shows. The readouts keep their one row above them. A screen reader hears the row as one image, named in words by the caller, since the annunciators are shorthand. Without them, an `Lcd` is drawn as it was.
- **The Player's display lights three.**
  - **The file's own rate,** such as "44.1k" or "96k".
  - **Its depth, or its codec:** "16bit" or "24bit" for a FLAC. An MP3 has no depth of its own, so "MP3" is lit in that place.
  - **The path:** "DIRECT" where the file's rate is the device's, or the rate it is resampled to, such as "→44.1k".
  - **In words,** for example "Signal path: 96 kHz, 24-bit, resampled to 48 kHz". Before a track, all three are unlit. A file whose head cannot be read, such as a WAV, lights only the rate it plays at.
- **Where it comes from.** `sourceFormat` in the audio package reads the file's head from its opening bytes, as the streamed path already did. A file in hand is read before the browser decodes it: decoding takes the bytes for its own, and reading them after failed the load. That was found by loading a file in the Player, not by a test. A streamed track gives the head it was already cut by.
- **Shorthand from the ADR's wording.** The decision above asked for "44.1 kHz · 16-bit · played as is". The display is 147 px wide, so it lights "44.1k 16bit DIRECT", and keeps the words for its name.
- **The display grew from 50 to 65 px tall** to hold the row. It keeps that height with no track loaded.
- **Tests:**
  - the library's pane names its annunciators and lights only the lit ones;
  - `signalPath` and `sourceFormat` are tested on the fixtures and on a 96 kHz, 24-bit FLAC's figures;
  - in the Player, a test loads a 44.1 kHz FLAC, a 48 kHz FLAC and an MP3, and reads the display's words against the device's own rate;
  - the resampled streamed start checks its words.
  - With "DIRECT" never lit, or the path never set on a load, the Player's test failed.
- **The display says only what reaches the fader,** as the consequences below say. A tempo away from 1×, the filter, or a level below unity changes the samples, and is not shown here.

## Step 5, the streaming resampler, 18 December 2026

[`resampler.ts`](../../packages/audio/src/resampler.ts) resamples a track decoded as it arrives, a piece at a time, to the deck's rate. [`arriving-audio.ts`](../../packages/audio/src/arriving-audio.ts) puts each decoded piece through it, so a library track at another rate than the device's now streams, as ADR 0032's slice 4a does for one at the same rate. Before, it took the opening-then-whole path.

**How it works.**

- **It is polyphase.** The two rates' ratio is a fraction of whole numbers, 160/147 from 44.1 to 48 kHz, so every output sample falls on one of a fixed number of places between two input samples. Each place's taps are worked out once.
- **Its taps are a windowed sinc:** 32 input samples each side, at the lower of the two rates, under Kaiser's window with β = 8.
- **It cuts at 0.92 of the lower rate's Nyquist frequency:** 20.3 kHz for a 44.1 kHz track or deck.
- **Each place's taps sum to one,** so a constant comes through unchanged.
- **It keeps what the next output needs of the last piece,** so the pieces join with no seam. However a track is cut into pieces, it gives the very samples one pass over the whole would give.
- **It refuses a ratio with more than 4,096 places,** such as 44,100 to 44,101 Hz. A track at such a rate takes the opening-then-whole path, and the Player's log says why.
- **Its length is Chrome's.** It counts a resampled track's samples as Chrome's `decodeAudioData` does: the length over the rates' ratio, in floating point. So 96,000 samples at 48 kHz make 88,199 at 44.1 kHz, not 88,200, and a track streamed is as long as the same file decoded whole.
- **The FLAC remap is skipped where the track is resampled.** It matches `decodeAudioData`'s own samples, and resampled samples are no longer those.

**What it was measured against.**

- **Tones against the same tones made at the new rate,** away from the track's ends. The error was 97 to 105 dB below full scale for tones up to 10 kHz, and 86 dB at 18 kHz. That was from 44.1 to 48 kHz and back, 96 to 44.1 kHz, and 22.05 to 48 kHz. A 30 kHz tone brought down from 96 to 44.1 kHz came out 100 dB below where it went in. Unchecked, it would have folded down to 14.1 kHz.
- **Chrome's own resampler, in [`decoders.spec.ts`](../../apps/playground/browser/decoders.spec.ts).** Each fixture was decoded as it arrives, 997 bytes at a time, at the other rate, and compared with what `decodeAudioData` gives at that rate. The two are as long as each other in every case. The chain fixtures' left channel holds tones, and the two agree within 85 dB at worst and 111 dB in their root mean square. Their right holds noise to the top of the band, 48 dB below full scale above 20.3 kHz, and there the two differ by up to 45 dB, because Chrome's filter passes more of it. Put through the same 15 kHz low-pass, the right agrees within 95 dB in its root mean square. So the two differ only where their filters do. An MP3 tone brought down from 48 kHz agrees less closely, within 79 dB at worst.
- **Its cost.** A second of stereo audio takes about 4.4 ms in Chrome on the machine above, and a second of mono 2.2 ms, so a four-minute stereo track takes about 1.1 s, spread over its arrival. This was first written here as 12 ms a second; that figure was not timed in the browser, and could not be had again. It was corrected on 19 December 2026, and a test in `decoders.spec.ts` now times it in the Player's own Chrome. It runs in a worker since [ADR 0034](0034-audio-work-off-the-page.md). It runs a piece at a time as the decoder gives them. Over the good link, a two-minute track at 48 kHz was ready 93 ms after it was asked for, and the whole of it was in place 0.7 s later. No task held the page for 50 ms or more.

**The tests can fail.**

- **Unit tests:** with the taps' places shifted by a hundredth of a sample, the window taken away, the cut not lowered for a lower rate, or the resampler letting go of an input sample too early or giving an output sample too soon, its tests failed. Each failed at least one test.
- **Browser tests:** with resampling turned off, both new tests failed, in [`ranged-start.spec.ts`](../../apps/playground/browser/ranged-start.spec.ts).

**Left for later:**

- **Moving it off the page's thread,** into a worker, should a measurement show the page stutter while a track arrives.
- **A track over two channels,** which still takes the opening-then-whole path.

## A device changed mid-session, 19 December 2026

- **The display had stopped telling the truth after a device change.** The Player opens its audio once, at the device's rate then. Change to a device at another rate, and the browser resamples everything to it. The display still said "played as is".
- **The Player now listens for the devices changing,** in [`output-device.ts`](../../apps/playground/src/output-device.ts).
  - On each `devicechange`, it reads the default output's rate, by a context made only to ask and closed at once.
  - Where the rate differs from the Player's own, [`signal-path.ts`](../../apps/playground/src/signal-path.ts) says so:
    - "OUT 44.1k" lights as a fourth annunciator;
    - "DIRECT" goes out;
    - the label says, for example, "played at 48 kHz, resampled by the browser to 44.1 kHz", or "resampled to 48 kHz, then by the browser to 44.1 kHz".
  - Back at the Player's rate, the display says nothing more.
- **Still not done: reopening the audio at the new rate.** It would stop both decks, and the tracks already decoded would need resampling again. It waits for a measured need, as before.
- **Not measured: what Chrome does when the device changes.** The browser tests cannot change the output device. Two things are open, to be measured by switching devices on a real machine:
  - whether `devicechange` fires when a device's rate is changed in the system's settings, without changing device;
  - whether the Player's context follows the new device at all, or stays on the old one.
- **Tests:**
  - **Unit:** the path's label and annunciators with the device at another rate, for a track played as is, for one the Player resamples, and for one whose head could not be read. Four annunciators in every case.
  - **In the Player:** a context made after the test names a rate is given it, as one made after a real change is given the new device's. With a 16-bit FLAC at the device's rate on the deck, the test fires `devicechange` at the other rate, and the display says the browser resamples. Fired back at the Player's rate, it says "played as is" again.
  - **Fault checks:** with the Player not listening for the change, or with the path ignoring the device's rate, that test failed.

## Alternatives

- **Keep 48 kHz.** One rate, nothing to change, and the picture's input as it is. Rejected: it resamples a CD-rate file twice on a 44.1 kHz device, which is most of the files a library holds, played through the most common rate a Mac's output runs at.
- **Open the context at each track's own rate.** The file would never be resampled by the Player. Rejected: both decks share one context, and two tracks of different rates could not be mixed. A new context for each track would stop the other deck. And the device would still resample, unless it ran at that rate too.
- **Decode every track at its own rate, and let the platter resample to the context.** One resampler for everything, and the most control. Rejected for now: it puts a windowed-sinc resampler in the platter's hot loop for every track, where most need none once the context runs at the device's rate. The streaming resampler can grow into this if a measurement asks.
- **A native app with exclusive access to the device.** The only way past the system's mixer. Rejected: the Player is a page, and stays one.

## Consequences

- On a device whose rate matches the file, the Player hands the system exactly the file's samples. What the system then does is its own.
- A 96 kHz or 192 kHz file is still played at the device's rate. The Player says so, and the listener can change it.
- The picture's input is resampled on devices that do not run at 48 kHz. Its window then covers the same 16.7 ms of sound, so the picture sees the same music, with its comparison against projectM unchanged.
- Code that took 48 kHz for granted now takes the context's rate. A test at 44.1 kHz and one at 48 kHz keep it honest.
- The DJ desk's crossfader, EQ and headroom are not changed here. A track mixed below unity is no longer played untouched, and the display says only what reaches the fader.

## What would show it

- The first test passes at 48 kHz before any change, and at 44.1 kHz after.
- On the machine above, a CD-rate FLAC plays in a 44.1 kHz context, and the display says it is played as it is.
- The picture's browser checks and its projectM comparison pass on a 44.1 kHz context.

## To be reviewed when

The first test is written; slice 4a's resampler is built; or a listener's device changes rate during a session often enough to matter.
