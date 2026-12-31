# ADR 0080 · Acid Man on Chain Studio

## Context

Chain Studio runs from a single HTML file in the browser and inside the Mac app.
Acid Man is the permanent Chain mascot. His expression should respond to the same audio and controls in both hosts and
leave the real-time thread alone.

## Decision

Build [AcidMan.mleko](../../player/AcidMan.mleko) with Conductor's checked-in
Blood/WASM compiler during the Chain build. Keep the adjacent apps/conductor
and packages/webgpu sources available. The score includes the standalone lab's
required Night Current track declaration and event handlers. Only the compiled
Milk.Preset composite enters Chain. The instrument continues to own all sound.

[The build adapter](../../player/acid-man.mjs) accepts the scalar, texture-free
operations used by this score. It packages Conductor's GLSL and adapts the
straight-line arithmetic to WGSL. New register bindings need explicit review.
There is no user-provided shader loading or Conductor audio runtime in the app.

[The screen](../../player/acid-screen.js) consumes the existing UI snapshot.
Time follows transport seconds. q1 receives the output peak, q2 logarithmic
cutoff, q3 resonance, q4 the accent dial and q5 active player key state. The
flanking traces are stylised level indicators. No PCM or FFT is collected.

WebGPU draws the badge through Mleko's openCathodeRay, fully warm. WebGL 2
uses the same composite with a simpler curve and scanlines. With neither API
the display uses a static glyph. Reduced motion freezes continuous effects. The
screen follows UI refresh, capped near 30 Hz or 10 Hz in Eco. No new audio
callback work, device permission or network connection is required.

## Live expressions and projection

[The expression selector](../../player/acid-expression.mjs) sets one of q6–q9
from Astra’s listening, answering, tension and breakdown signals during Play
and Record. Breakdowns take precedence over replies, then builds, then
listening. The resting grin returns on Stop or Replay. The eyes and mouth
carry the expression even when a held key turns the face amber.

The resting face borrows the yellow badge, angular waveform eyes, broken
ring and melting grin from [the panel logo](../../player/acid-pal.webp).
The traces inside the eyes are stylised oscillator shapes.

## Surface and motion

The score shades the face as curved enamel with a moving highlight, a coloured
shadow and bright edges around the cutouts. A travelling wave groups pixels
into cells and bends narrow rows. The drips stretch with the signal. Beyond
the ring, displaced contours carry small fragments away from the face.
Fine grain uses physical pixels while the larger cells scale with the face.

Peak and resonance increase displacement. Cutoff moves the wave front.
Tension intensifies the distortion and a breakdown softens it. All movement
uses transport time. Reduced motion holds the shader clock and continuous
controls at zero, while discrete Astra expression changes remain visible.
The composite needs one draw before the existing CRT pass, with no history
texture, extra audio data or host animation loop.

## Controls

Click the tube or focus it and press Space or Enter. The same canvas moves
to a full-screen stage, falling back to the window if full screen is denied.
Once projected, Space starts or stops playback. This lets a complete score
run in full screen from its first frame. Click again or press Escape to
return to the instrument without stopping.
Escape in the instrument still stops playback. The render surface is capped
at 1920 pixels on its longest side and the face scales to the shorter side.

## Verification

From acid-pal/player run `node --test acid-man-test.mjs` and `npm run chain`.
Open dist/ACID-PAL-Chain.html. Expand Duet Mix on the Pressure starter, choose
Jam with Astra and hold G. The yellow grin turns amber. Release and stop to
restore the resting face. Inspect the acidTube element's data-renderer for
mleko-crt or webgl2. On the Mac use ⌘J and check ⌘T separately for audio timing.
