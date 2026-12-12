# Plan: Rack view, phase 2, mixing by plugging

Status: approved, 2026-12-09, with all three recommendations below. Nothing is built. Phase 2 of
[the Rack view](2026-12-08-rack-player-view.md), after
[phase 1](2026-12-09-rack-view-phase-1.md).

## Summary

| Question       | Recommendation                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------------- |
| What ships     | A Beat module, a fade input on the Mix, and blend modes beyond a crossfade                           |
| Beat           | Deck A's analysed beat as a control signal, with a rate and a shape, on the audible clock            |
| Mix fade input | The cable adds to the fader, scaled by a depth knob on the Mix, as a CV input does on hardware       |
| Blend modes    | Fade, Add, Screen, Multiply, Difference, on a selector. The fader is how much of B goes onto A       |
| Where it runs  | In the Rack program's frame loop, read from the same heard time as the pictures, not the view's poll |
| Default patch  | Unchanged: the fade input has no default, so a fresh rack looks exactly as phase 1's                 |
| Not in phase 2 | Line in module, saving a patch, adding and removing modules, Disco on Main                           |

## How it fits the code today

- **The heard time.** The Rack program reads PCM through `read(pcm)`, which returns the
  track time of what is being heard. The Player's beat lamp uses the same number. The
  Beat's signal is worked out from it each frame, so a beat on Main lands with the sound.
- **The beat grid.** `first-light.ts` keeps deck A's followed beat as `gridA`, and DJ mode
  knows its beat count and downbeat. `beatPhase(grid, seconds)` in `@widmo/audio` already
  says how far into its beat a moment is.
- **Kinds.** The library has `Control` as a kind, coloured blue, and lets audio and
  control join, as voltages do. A `Port` lamp already shows a control reading, and
  whether it is negative.
- **The blend.** `openCompositor` in `@widmo/webgpu` mixes two pictures by `amounts.z`. Its
  fourth uniform, `amounts.w`, is unused: the blend mode goes there. DJ mode passes 0 and
  is unchanged.
- **Controls.** `Selector` (a knob that clicks between named positions), `Knob`, `Fader`,
  `Port` and `Lamp` are all in the library. No new control is needed.

## The modules

```
 ┌─ BEAT ──────────┐   ┌─ MIX ────────────────────┐
 │ ● on the beat   │   │ fader A ──── B           │
 │ (rate)  (shape) │   │ (blend)      (depth)     │
 │ Beat ½bar Bar 2 │   │ Fade Add Screen Mult Diff│
 │ Swing Pulse Ramp│   │ ○ A   ○ B   ○ fade  ● out│
 │ ● out           │   └──────────────────────────┘
 └─────────────────┘
```

- **Beat.** In the empty place on the rack's second row, beside the Milks.
  - **Rate:** Beat, 2 beats, Bar, 2 bars. A bar is four beats, counted from DJ mode's
    downbeat where it has one, else from the grid's first beat.
  - **Shape:** Swing (a sine), Pulse (on for the first half), Ramp (rising, then dropping
    back on the next).
  - A lamp lit on each beat, as the Player's is.
  - A control output, from −1 to 1. Its port lamp shows the value.
  - With no track, or no beat found, the output is 0, and the module says "No beat".
    Paused, the heard time stops, so the output holds where it was.
- **Mix.** Gains three things:
  - a fade input socket, of the control kind;
  - a depth knob, from 0 to 1, starting at 1;
  - a blend selector, starting at Fade.

  The fade is the fader plus half the depth times the input, held between 0 and 1. So with
  the fader at its centre and the depth at 1, a Swing takes Main from all A to all B and
  back.

## Steps

Each step is one commit, with its tests, and leaves every existing check passing.

### 1. Blend modes in the compositor

In `@widmo/webgpu`, `openCompositor.draw` takes a blend mode. In linear light:

| Mode       | B onto A, at the fader's amount `t` |
| ---------- | ----------------------------------- |
| Fade       | `mix(A, B, t)`, as today            |
| Add        | `mix(A, min(A + B, 1), t)`          |
| Screen     | `mix(A, 1 − (1 − A)(1 − B), t)`     |
| Multiply   | `mix(A, A × B, t)`                  |
| Difference | `mix(A, abs(A − B), t)`             |

- Tests: a browser test draws two flat colours in each mode and reads back each pixel
  against a reference worked out on the CPU. DJ mode's pixel tests pass unchanged.
- Done, 2026-12-09. `openCompositor.draw` takes a `Blend`, from `blends`, and the Rack
  program has `setBlend`. Only a crossfade shows B alone at the fader's far end. A browser
  test checks every mode at half and full against the CPU, within 2 of 255. Made to draw
  Screen as Add, the test fails.

### 2. The graph's new ports

In `rack-graph.ts`: `beat-out` (control) and `mix-fade-in` (control), with no default.

- The graph also says what drives the fade: nothing, the Beat, or the Track (decision 2).
- The view refuses the Beat into a Milk's audio input, in words, and the cable stays in
  hand, as the Mix refusing its own picture does.
- Property tests:
  - the fade never wakes a Milk, nor puts one to sleep;
  - a patch with no fade cable gives exactly phase 1's graph.
- Done, 2026-12-09. `rackGraph` gives `fade`: Nothing, Beat or Track. `rackStep` refuses
  the Beat into a Milk from either end, in words, with the cable kept in hand. Property
  tests show the fade never changes what the screens show or which Milks run, and that no
  patch puts the Beat into a Milk. The sockets reach the panel in step 5.

### 3. The Beat's signal, as a plain function

`rack-beat.ts`: given the grid, the beat count, the downbeat, the heard time, a rate and a
shape, the output from −1 to 1.

- Property tests:
  - it is always within −1 and 1;
  - it repeats once each rate's length;
  - Pulse turns on at each beat of its rate;
  - with no grid, it is 0.
- A level follower for the Track into the fade input, if decision 2 holds: the
  meter's own fall, so it moves as the meter does.
- Done, 2026-12-09. `rack-beat.ts` counts beats through every change of tempo, with no
  beat lost or doubled at a join, and gives the Beat's signal and its lamp from that. The
  Track's level follows the meter's own fall. Nine tests, five of them over random beat
  grids; each of two deliberate breaks, a beat count not snapped at a join and bars not
  snapped to the downbeat, fails one.

### 4. The fade in the program

`openRackProgram` gains `setFade({ source, depth })`, `setBlend(mode)` and
`setBeats(grid, count, downbeat)`. Each frame it works out the fade from the heard time
it already reads, before drawing.

- Tests, on the harness page:
  - with a steady tempo, a red Milk A and a blue Milk B, Main swings between them on the
    beat;
  - with no fade cable, `setMix` alone decides Main, as in phase 1;
  - each blend mode shows on Main.
- The measurement of beat onset to Main's change needs the track's own beat and sound,
  so it moved to step 6.
- Done, 2026-12-09. The program reads the heard time and sound once a frame, only while a
  cable is in the fade, and moves the fade by half the depth times the input. `stats`
  says what drives the fade, the input and the fade drawn. Five browser tests hold the
  heard time on and off the beat and read Main. Made to keep the Pulse under reduced
  motion, the reduced-motion test fails.

### 5. The view

The Beat module and the Mix's new controls in `rack-view.ts`, from library parts only.

- Unit tests: patching the Beat into the fade, the refusal, and each control's message.
- Browser tests:
  - the keyboard path reaches the new sockets and controls;
  - the legend and held-cable layout test also covers the Beat module, at both widths
    and in forced colours.
- Done, 2026-12-09. The Beat fills the second row beside the Milks: a lamp, Rate and
  Shape selectors, and its socket, whose lamp shows its output. The Mix is two units
  wider, and the Outputs two narrower, for the fade socket; its blend selector sits above
  its depth knob. The library's `Selector` gained an optional `spread`, the angle between
  positions, so "2 beats" and "Bar" do not touch. Unit tests cover the new messages and
  the refusal; a browser test turns every new control and patches the Beat from the
  keyboard. Until step 6 the session's Beat shows "No beat".

### 6. Into the session

- `mountRack` gains `beats()`, giving deck A's grid, beat count and downbeat. A new track
  or a changed beat count reaches the Beat at once.
- A browser test plays the steady tone fixture, patches the Beat into the fade, and checks
  Main swings while playing and holds while paused. Switching views keeps the patch.
- Measured, by the audio-sync method of phase 1, on the pulses: beat onset to the fade
  Main is drawn with. It should match the audio-sync numbers.
- Done, 2026-12-09. The session gives the Rack deck A's beat each time it refreshes, and
  the program lights the Beat's lamp and socket from its own frame loop, telling the view
  only when they change. A browser test decodes every track to clicks at 120 bpm,
  patches a Pulse into the fade by keyboard, sees Main go all the way to B and back and
  the lamp blink, holds while paused, and keeps the patch across views. Beat onset to
  Main's fade: median 12.9 ms and worst 25.5 ms, against 8.5 ms and 21.7 ms for audio
  onset to picture on the same build, a quarter of a frame later.
  [Results](../../verification/rack-view/RESULTS.md#phase-2-beat-onset-to-mains-fade)

### 7. Phase 2 checks and pictures

The list below, with screenshots of the Beat patched into the fade, in every look and at
both widths, added to `verification/rack-view/RESULTS.md`.

- Done, 2026-12-09. Screenshots in each look at both widths, with the Beat patched into
  the fade. They showed the Blend's top names touching, and the Outputs' wrapped socket
  mark on MON 1 at 600 wide: the library's Selector gained a `stagger` option, and the
  sockets' lines sit further apart. A session test of a track with no beat was added for
  "the Beat says why". Each item below is checked, with its evidence, in
  [RESULTS.md](../../verification/rack-view/RESULTS.md#phase-2-checked-against-the-design).

## Done means

- The Beat into the Mix's fade swings Main on the beat. Beat onset to Main's change
  matches the audio-sync numbers of phase 1.
- Each blend mode matches its CPU reference. DJ mode's pictures are unchanged.
- A track with no beat found leaves the fade at the fader, and the Beat says why.
- A fresh rack, with no fade cable, is exactly phase 1's.
- The keyboard reaches and patches every new socket, and works every new control.
- Forced colours and reduced motion for every new part. Under reduced motion, Pulse and
  Ramp are softened to Swing, so Main never cuts on the beat.
- `bun run check` passes in full.

## Decisions, approved 2026-12-09

1. **What the fade input does to the fader.** Approved: it adds to the fader, scaled by
   a depth knob on the Mix. The fader then sets where the swing is centred, as a CV
   input works on hardware. The alternative, the cable taking the fade over and the fader
   doing nothing, is simpler, but leaves a control on the panel that does nothing.
2. **The Track's audio into the fade.** The library lets audio and control join, as on
   hardware. Approved: allow it, and the fade follows the track's level, so loud
   passages bring in B. It costs one level follower, and it is the kind of thing a rack
   is for. The alternative is to refuse it in words, as the Beat into a Milk is refused.
3. **Blend modes.** Approved: the five above, with the fader as how much of B goes
   onto A. Fade is today's crossfade, so DJ mode and a fresh rack are unchanged. More
   modes can follow; each is one line of the shader and one row of its test.
