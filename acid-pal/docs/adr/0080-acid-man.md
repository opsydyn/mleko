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

[The build adapter](../../player/acid-man.mjs) accepts straight-line arithmetic
and a single lookup of the previous frame with `tex2D(sampler_main, ...)`.
It packages Conductor's GLSL and translates the lookup and the two-argument
polar angle to WGSL. New register bindings need explicit review.
There is no user-provided shader loading or Conductor audio runtime in the app.

[The screen](../../player/acid-screen.js) consumes the existing UI snapshot.
Time follows transport seconds. q1 receives the output peak, q2 logarithmic
cutoff, q3 resonance, q4 the accent dial and q5 active player key state. The
side traces are stylised saw and pulse shapes. No PCM or FFT is collected.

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
The eyes carry stylised oscillator shapes. The left zigzag scrolls outward
one cycle per beat, the right pulse one cycle every two beats. Both traces
taper inside the sockets and rise with peak level, resonance and the beat.
Answering and breakdown expressions replace the waves with arched and
closed lids. Stop and reduced motion hold the traces still.

## Surface and motion

The score shades the face as curved enamel with a moving highlight, a coloured
shadow and bright edges around the cutouts. A travelling wave groups pixels
into cells and bends narrow rows. The drips stretch with the signal. Beyond
the ring, mirrored contours fold the panel's checker stripe into a tunnel.
The two sides trace the saw and pulse shapes from the eyes.
Fine grain uses physical pixels while the larger cells scale with the face.

Peak and resonance increase displacement. Cutoff moves the wave front.
Tension intensifies the distortion and a breakdown softens it. All movement
uses transport time. Reduced motion holds the shader clock and continuous
controls at zero, while discrete Astra expression changes remain visible.

## Beat and feedback

q10 is elapsed beats, calculated from the transport frame clock and the
score BPM. The projection breathes on the beat and shifts between four and
seven lobes over an eight-bar cycle in 4/4. The flow draws inward for a
listening phrase, expands for an answer and decays faster in a breakdown.

q11 is the elapsed transport time in seconds between rendered frames.
Motion and feedback decay use that interval to accommodate both normal and
Eco refresh. The shader masks feedback away from the eyes, mouth and edge of
the texture. It ignores history on the first frame, after a resize, on stop,
in reduced motion, or when time moves backwards or jumps by over 250 ms.

WebGPU alternates between two named offscreen targets in the existing
cathode ray pass. WebGL 2 alternates between two RGBA8 textures on one
framebuffer and draws the glass in a separate pass. Both use the previous
frame before the screen curvature and scanlines, so the trails carry the
artwork without repeatedly filtering it through the glass. Two colour images
at 1920 × 1080 use about 15.8 MiB. The history stays on the GPU.

## Controls

Click the tube or focus it and press Space or Enter. The same canvas moves
to a full-screen stage, falling back to the window if full screen is denied.
Once projected, Space starts or stops playback. Shift+R dispatches the
existing Jam with Astra command, including its transport and score checks.
R retains ordinary Record and T replays a loaded take. This allows the
display to settle before the first audio frame. It does not change how
Core Audio starts or guarantee uninterrupted delivery.
Click again or press Escape to
return to the instrument without stopping.
Escape in the instrument still stops playback. The render surface is capped
at 1920 pixels on its longest side and the face scales to the shorter side.

## Verification

From acid-pal/player run `node --test acid-man-test.mjs` and `npm run chain`.
Open dist/ACID-PAL-Chain.html. Expand Duet Mix on the Pressure starter, choose
Jam with Astra and hold G. The yellow grin turns amber. Release and stop to
restore the resting face. Inspect the acidTube element's data-renderer for
mleko-crt or webgl2. Run `python3 check_acid_man.py` with Playwright
and Chrome for the normal and forced fallback paths, including resize,
focus, reduced motion and clearing the previous frame. On the Mac use ⌘J and check ⌘T separately for audio timing.
