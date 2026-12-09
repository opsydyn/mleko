# Rack view verification

The design is in [the Rack view plan](../../docs/plans/2026-12-08-rack-player-view.md), and
phase 1's steps are in [its phase 1 plan](../../docs/plans/2026-12-09-rack-view-phase-1.md).

## The three-preset gate

Before the third Milk ships, three demanding presets must hold DJ mode's frame numbers.
They do.

Chrome 159 ran the rack test scene from the production playground build. All three Milks
ran DJ mode's demanding blur preset (`long-preset.milk`, the same file and hash as
[DJ mode's 1080p runs](../dj-mode/RESULTS.md)). Main was 1920 × 1080, showing the Mix at its
centre, so both of its sides were drawn every frame. Each monitor was 640 × 360, showing
Milk A and Milk C. The run lasted ten minutes, and then C slept for two minutes while two
Milks ran.

| Measurement                 |           Three Milks |   Two Milks, C asleep |    DJ mode, two decks |
| --------------------------- | --------------------: | --------------------: | --------------------: |
| Duration                    |                10 min |                 2 min |                10 min |
| Frames                      |                36,025 |                 7,205 |                35,999 |
| Median / p95 / p99 interval | 16.7 / 16.7 / 16.8 ms | 16.7 / 16.7 / 16.8 ms | 16.7 / 16.7 / 16.8 ms |
| Longest interval            |               16.8 ms |               16.8 ms |               33.4 ms |
| Intervals of 25 ms or more  |                     0 |                     0 |                    13 |
| Render passes per frame     |                    33 |                    23 |                    19 |

Every frame stepped each awake Milk once: 36,024 steps each for A, B and C. With C asleep,
C was stepped 0 times, and each frame drew 10 fewer render passes. A sleeping Milk costs
no GPU time. [Capture with bundle hashes and every interval](three-presets-1080p.json) ·
[Probe](three-presets.mjs)

The DJ mode column is its [integration run](../dj-mode/integration-10m-summary.json), on
an earlier build, while the machine also ran development checks.

### What this does not measure

- **Audio.** The test scene's Milks hear silence. Audio onset to picture is measured
  below, in the running session. Drift over a long run is not.
- **Timing source.** Intervals here are the program's own frame timestamps, taken at each
  draw. DJ mode's probe stamped each GPU submission. Both follow the display's frames.
- **One machine.** These are headless Chrome runs on one Mac, which did not record its GPU adapter. Slower
  GPUs may not hold three. The design's fallback, which lets only two Milks run at once,
  is not built.

## Phase 1, checked against the design

Each item of [the design's verification list](../../docs/plans/2026-12-08-rack-player-view.md#verification),
with what shows it. Chrome 159, headless, from the production playground build, on one
Mac, on 9 December 2026.

| The design asks                                                                      | Shown by                                                                                                                                                                     | Result                                                          |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| A fresh Rack plays a track with two presets mixed on Main and the third on a monitor | [Rack view test](../../apps/playground/browser/rack-view.spec.ts): "opens with two pictures mixed on Main"; the Mix opens at its centre                                      | Main shows A and B, half each; Monitor 2 shows C                |
| Every patch change shows on its screen within a frame                                | Same file, "shows a patch on its monitor at the very next frame": the screen is read inside each animation frame, before and after the patch                                 | The next frame shows it, each of three times                    |
| …with no audio glitch                                                                | [Rack session test](../../apps/playground/browser/rack-session.spec.ts), "repatching during playback": a steady tone, a tap on the master, three patches and three unpatches | No silence longer than 20 ms                                    |
| Switching Player, DJ and Rack during playback keeps the track and its position       | Same file, "keeps deck A playing": Player → Rack → DJ → Rack, the tap listening throughout                                                                                   | The playhead moves in each view; no silence longer than 20 ms   |
| A sleeping Milk costs no GPU time, measured                                          | [The three-preset gate](#the-three-preset-gate)                                                                                                                              | A sleeping Milk stepped 0 times; 10 fewer render passes a frame |
| The three-preset long-run numbers match DJ mode's                                    | [The three-preset gate](#the-three-preset-gate)                                                                                                                              | p99 16.8 ms, as DJ; longest 16.8 ms against DJ's 33.4 ms        |
| The keyboard path reaches and patches every socket                                   | Rack view test, "reaches every socket by keyboard"; [unit test](../../apps/playground/src/rack-view.test.ts), "patches every input from every output of its kind"            | All 13 sockets take the focus; all 21 pairs of a kind patch     |
| Screenshots in dark, light and forced colours, at desktop and narrow widths          | [Below](#screenshots)                                                                                                                                                        | Taken; there is no light scheme, see below                      |

The audio and frame tests were each made to fail once, to show they can. The audio tests fail when entering the Rack
drops 100 ms of audio (97 ms of silence heard). The frame test fails when the program
applies a patch 50 ms late.

## Audio onset to picture

The Player's [audio-sync probe](../audio-sync/RESULTS.md) method, in the Rack: the same 39
pulses (the same MP3, SHA-256 `e559fe79…`) played on deck A, shown in the Rack with Main at
1920 × 1080 and both monitors at 640 × 360, all three Milks awake. A tap on the master
hears each pulse, and each GPU submission records when the waveform the Milks upload first
carries it.

| Route                           | Pulse matches | Median offset | p95 offset | Worst offset | p99 frame interval | Estimated missed refreshes |
| ------------------------------- | ------------: | ------------: | ---------: | -----------: | -----------------: | -------------------------: |
| Rack, three Milks               |         39/39 |      10.77 ms |   21.17 ms |     22.48 ms |            16.8 ms |                          0 |
| Player, local file (2 December) |         39/39 |       9.67 ms |   20.60 ms |     22.48 ms |            16.8 ms |                          0 |

The Rack keeps the Player's timing. One run each, so millisecond differences are not
attributed to the Rack. [Capture](audio-sync-1080p.json) · [Probe](audio-sync.mjs)

## Phase 2: beat onset to Main's fade

The same 39 pulses, shown the same way, with the Beat patched into the Mix's fade by
keyboard as a Pulse, the fader at its centre and the depth full: Main is all B for the
first half of each beat the analyser found, and all A for the second. A tap on the master
hears each pulse; each time Main is first drawn with the fade risen to B, the audio clock
is noted. Measured on 9 December, with phase 1's audio-onset probe run again beside it on
the same build.

| Route                                    | Pulse matches | Median offset | p95 offset | Worst offset | p99 frame interval | Estimated missed refreshes |
| ---------------------------------------- | ------------: | ------------: | ---------: | -----------: | -----------------: | -------------------------: |
| Beat into the fade, pulse to Main's rise |         39/39 |      12.90 ms |   24.17 ms |     25.50 ms |            16.8 ms |                          0 |
| Audio onset to picture, run again        |         39/39 |       8.52 ms |   20.81 ms |     21.65 ms |            16.8 ms |                          0 |

The Beat lands about 4 ms after the picture hears the same pulse, a quarter of a frame:
the Beat follows where the analyser placed the beat, not the sound itself, so its placement
adds to the picture's own lag. Both stay within two frames of the sound.
[Capture](beat-sync-1080p.json) · [Probe](beat-sync.mjs)

## Screenshots

The Rack in the running session, with a track on deck A and a cable held from Milk B's
picture out. The playground offers two themes, Standard and Mleko, both dark.

|                | Desktop, 1440 wide                               | Narrow, 600 wide                               |
| -------------- | ------------------------------------------------ | ---------------------------------------------- |
| Standard       | [standard-desktop](screens/standard-desktop.jpg) | [standard-narrow](screens/standard-narrow.jpg) |
| Mleko          | [mleko-desktop](screens/mleko-desktop.jpg)       | [mleko-narrow](screens/mleko-narrow.jpg)       |
| Forced colours | [forced-desktop](screens/forced-desktop.jpg)     | [forced-narrow](screens/forced-narrow.jpg)     |

- **Light.** Neither the playground nor the control library has a light colour scheme;
  the page sets `color-scheme: dark`. Asked for light, the rack drew every byte the same
  as dark. A light screenshot would show nothing new, so there is none.
- **Seen in the first set, and fixed.** In forced colours at 600 wide, the Track module's
  OUT legend sat on its bottom rail: each meter lamp gained an edge, and the Track's face
  had no room to spare. The meters now have a set height, and the waveform gives way
  where a panel is short. A cable held by keyboard from a socket near the rack's foot hung
  below the rack, over the Patch line; it now rests above such a socket. A
  [browser test](../../apps/playground/browser/rack-view.spec.ts) holds both, at 600 and
  1440 wide, with and without forced colours.

### Phase 2: the Beat in the fade

The same, with the track a click each half second, so the Beat finds 120 bpm, and the
Beat patched into the Mix's fade by keyboard, as a Pulse, with the Blend on Screen. Main
is shot at whichever point of the beat it had reached.

|                | Desktop, 1440 wide                                       | Narrow, 600 wide                                       |
| -------------- | -------------------------------------------------------- | ------------------------------------------------------ |
| Standard       | [standard-desktop](screens/phase-2/standard-desktop.jpg) | [standard-narrow](screens/phase-2/standard-narrow.jpg) |
| Mleko          | [mleko-desktop](screens/phase-2/mleko-desktop.jpg)       | [mleko-narrow](screens/phase-2/mleko-narrow.jpg)       |
| Forced colours | [forced-desktop](screens/phase-2/forced-desktop.jpg)     | [forced-narrow](screens/phase-2/forced-narrow.jpg)     |

- **Light.** Not compared this time: the Beat's lamp blinks, so two shots differ whatever
  the scheme. Phase 1 showed the rack has no light scheme, and phase 2 adds none.
- **Seen in the first set, and fixed.** The Blend selector's top three names, Add,
  Screen and Multiply, touched at every width. The library's Selector gained a `stagger`
  option, which prints every other name one line further out, and Blend uses it. At 600
  wide, the Outputs' third socket wraps to a line of its own, and its MLK C mark sat on
  MON 1; the sockets' lines now sit further apart. A script checked every module's text
  against every other at 600, 760, 900 and 1440 wide, with and without forced colours:
  nothing touches.

### Phase 3: Line in, a Milk out, and Disco

Milk C taken out, a Line in put in its place and patched into Milk A by keyboard,
listening to a tone in place of an audio interface; then Disco on Main, at the same size.

|                | Desktop, 1440 wide                                       | Narrow, 600 wide                                       | Disco, desktop                                                       | Disco, narrow                                                      |
| -------------- | -------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Standard       | [standard-desktop](screens/phase-3/standard-desktop.jpg) | [standard-narrow](screens/phase-3/standard-narrow.jpg) | [disco-standard-desktop](screens/phase-3/disco-standard-desktop.jpg) | [disco-standard-narrow](screens/phase-3/disco-standard-narrow.jpg) |
| Mleko          | [mleko-desktop](screens/phase-3/mleko-desktop.jpg)       | [mleko-narrow](screens/phase-3/mleko-narrow.jpg)       | [disco-mleko-desktop](screens/phase-3/disco-mleko-desktop.jpg)       | [disco-mleko-narrow](screens/phase-3/disco-mleko-narrow.jpg)       |
| Forced colours | [forced-desktop](screens/phase-3/forced-desktop.jpg)     | [forced-narrow](screens/phase-3/forced-narrow.jpg)     | [disco-forced-desktop](screens/phase-3/disco-forced-desktop.jpg)     | [disco-forced-narrow](screens/phase-3/disco-forced-narrow.jpg)     |

- **Light.** Asked for light, the rack drew 28 bytes of about six million differently
  from dark: the meters and the Line in's lamp follow a live tone, so two shots differ a
  little whatever the scheme. There is still no light scheme.
- **Seen in the first set, and fixed.** The cable from the Line in to Milk A, between two
  sockets at the rack's foot and far apart, hung about 200 px below the rack, over the
  status line at 1440 wide and over the Patch line at 600. The library's rope now has a
  floor at the rack's foot: a long cable lies along the bottom rail, as one lies on a
  shelf. Rope tests hold the floor, still and swinging, for any ends; a
  [browser test](../../apps/playground/browser/rack-view.spec.ts) holds the cable inside
  the rack at 600 and 1440 wide, with and without forced colours.
- **Reduced motion.** Disco has no motion of its own; its fader and selector are the
  library's, which already honour it. Cables under reduced motion take the still shape,
  which keeps the same floor.

### After phase 3: the screens as old televisions

TV set to All: every screen in a television's cabinet, its picture through a tube; then
Disco through the tube.

|                | Desktop, 1440 wide                                  | Narrow, 600 wide                                  | Disco, desktop                                                  | Disco, narrow                                                 |
| -------------- | --------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------- |
| Standard       | [standard-desktop](screens/tv/standard-desktop.jpg) | [standard-narrow](screens/tv/standard-narrow.jpg) | [disco-standard-desktop](screens/tv/disco-standard-desktop.jpg) | [disco-standard-narrow](screens/tv/disco-standard-narrow.jpg) |
| Mleko          | [mleko-desktop](screens/tv/mleko-desktop.jpg)       | [mleko-narrow](screens/tv/mleko-narrow.jpg)       | [disco-mleko-desktop](screens/tv/disco-mleko-desktop.jpg)       | [disco-mleko-narrow](screens/tv/disco-mleko-narrow.jpg)       |
| Forced colours | [forced-desktop](screens/tv/forced-desktop.jpg)     | [forced-narrow](screens/tv/forced-narrow.jpg)     | [disco-forced-desktop](screens/tv/disco-forced-desktop.jpg)     | [disco-forced-narrow](screens/tv/disco-forced-narrow.jpg)     |

- **Seen in the first set, and fixed.** The TV selector's two middle names, Main and
  Monitors, both sit on the outer arc and ran together. It now spreads its positions
  wider than the Blend does.
- **Forced colours.** Plain pictures and plain bezels, though TV is set to All.

### After phase 3: the screens in the rack's case

The screens sat apart from the rack, as if floating beside it. Now they are held in the
case: each rack row runs on into a bay, the library's new `Bay`, with the same rails
above and below over the same dark slot and a plain plate screwed in at its corners. Main
is in the top row's bay; the monitors, the status line and the lists' key are in the
bottom row's. On a desktop the bays touch the rack and are exactly as tall as its rows,
so the rails run unbroken from the modules across the screens; on a narrow window the
two bays stand over the rack.

|                | Desktop, 1440 wide                                        | Narrow, 600 wide                                        | Disco, desktop                                                        |
| -------------- | --------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------- |
| Standard       | [standard-desktop](screens/one-case/standard-desktop.jpg) | [standard-narrow](screens/one-case/standard-narrow.jpg) | [disco-standard-desktop](screens/one-case/disco-standard-desktop.jpg) |
| Mleko          | [mleko-desktop](screens/one-case/mleko-desktop.jpg)       | [mleko-narrow](screens/one-case/mleko-narrow.jpg)       | [disco-mleko-desktop](screens/one-case/disco-mleko-desktop.jpg)       |
| Forced colours | [forced-desktop](screens/one-case/forced-desktop.jpg)     | [forced-narrow](screens/one-case/forced-narrow.jpg)     | [disco-forced-desktop](screens/one-case/disco-forced-desktop.jpg)     |

- **Tested.** The bay's unit test: a rail, the plate and a rail, in a row's proportions,
  the plate named, four screws, and no container on the plate, so Disco's glass can
  still fill the window. At 1920 by 1080, 1440 by 900, 1280 by 720 and 1100 by 640, each
  bay starts where the rack ends and is level with its row to the pixel, Main in the top
  bay, the monitors and key in the bottom; a mutant with a gap between rack and bays
  fails all four. At 1000 and 600 wide, with a long status line, the bays hold their
  screens and key and the page is the window's width; a mutant without the bay's
  one-column rule fails at 600.
- **Measured, not tested.** Also level at 1600 by 850 and 2560 by 1300, and Disco fills
  the window at 1600 by 850.
- **Seen while building, and fixed.** The rack still spanned a second grid row from the
  layout before, so the bays had no height; and a long status line held the narrow
  bottom bay open past its plate.
- **Then, as asked, nearer still.** Held to 16:9, Main sat small in the middle of its bay
  with bare plate either side, and still looked apart from the rack. On a desktop each
  screen now fills its bay to the plate's margins, Main across the top bay and the
  monitors side by side across the bottom, and the pictures draw at that shape; narrow
  windows keep 16:9. Tested: Main and the second monitor reach within 48px of their
  bays' sides at all four sizes; a mutant holding the glass to 16:9 fails all four.

### After phase 3: one pane of glass on a desktop

From 1100 by 640 up, the Rack view is the window's height and never scrolls, as the DJ
desk is: the rack down the left, scaled to the height (its unit is its width over 38, and
its width is set from the height), and the screens beside it, Main over the two
monitors. Under them, the rack's status line and a key that opens the patch and module
lists in a drawer from the window's right edge: the library's new `Drawer`, inert while
shut. Below that size the view scrolls as before, its screens over its rack.

|                | Desktop, 1440 wide                                        | Narrow, 600 wide                                        | Disco, desktop                                                        |
| -------------- | --------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------- |
| Standard       | [standard-desktop](screens/one-pane/standard-desktop.jpg) | [standard-narrow](screens/one-pane/standard-narrow.jpg) | [disco-standard-desktop](screens/one-pane/disco-standard-desktop.jpg) |
| Mleko          | [mleko-desktop](screens/one-pane/mleko-desktop.jpg)       | [mleko-narrow](screens/one-pane/mleko-narrow.jpg)       | [disco-mleko-desktop](screens/one-pane/disco-mleko-desktop.jpg)       |
| Forced colours | [forced-desktop](screens/one-pane/forced-desktop.jpg)     | [forced-narrow](screens/one-pane/forced-narrow.jpg)     | [disco-forced-desktop](screens/one-pane/disco-forced-desktop.jpg)     |

- **Tested.** At 1920 by 1080, 1440 by 900, 1280 by 720 and 1100 by 640: no scroll; the
  rack, screens and key inside the window; the rack at least three quarters of its
  height; a cable patched across the scaled rack on both its sockets; the drawer shut
  and out of reach, opened by its key with the focus in it, and shut by Escape with the
  focus back on the key. At 1000 by 800 the view scrolls, its screens over its rack.
- **Seen while building, and fixed.** The rack held its own column open at the width the
  fallback unit gave it, so it never shrank to the height and ran under the status line;
  its column is now the stage's width. A long status line held the narrow page open past
  the window; the page's column is now the window's width.

## Phase 3, checked against the design

| Done means                                                                              | Evidence                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A reload brings the rack back as it was left; Reset gives a fresh rack                  | [rack-session.spec](../../apps/playground/browser/rack-session.spec.ts): cables, Blend and a dropped preset come back after a reload, and Reset clears them for good; a module taken out stays out; the kept form's unit and property tests |
| Storage that refuses, is full or holds nonsense never stops the Rack, and says so       | Session tests of a refusing `setItem`, of a value that is no JSON, and of one partly wrong, each with what the status line says                                                                                                             |
| Any module but the Track, Mix and Outputs can be removed and added back, cables and all | Unit tests of taking out and putting back, and of refusing a fixed module; a session test by keyboard across a reload; the Modules list's library tests                                                                                     |
| A Milk can follow the line input, and a refusal says why without breaking the rack      | Session tests of a fake input driving Milk A, shared with the Player's jack and let go of when unpatched, and of a refusal; five unit tests of the shared input                                                                             |
| Disco shows Main alone at full resolution, and the monitors cost nothing, measured      | Session tests: Main's glass and canvas fill the window; in Disco the monitors draw no frame and Milk C, on a monitor alone, takes no step. Measured as frames drawn, not GPU time                                                           |
| A fresh rack, never changed, is exactly phase 2's                                       | Phase 1 and 2's tests unchanged and passing                                                                                                                                                                                                 |
| Forced colours and reduced motion for every new part                                    | The screenshots above; the cable test in forced colours; see Reduced motion above                                                                                                                                                           |
| `bun run check` passes in full                                                          | Format, lint, types, dead code, every unit test, the GPU suite and the showcase suite passed on 9 December                                                                                                                                  |

## Phase 2, checked against the design

| Done means                                                              | Evidence                                                                                                                                                                                                      |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The Beat into the fade swings Main on the beat, in time with the sound  | A [program test](../../apps/playground/browser/rack-program.spec.ts) and a [session test](../../apps/playground/browser/rack-session.spec.ts); [beat onset to Main's fade](#phase-2-beat-onset-to-mains-fade) |
| Each blend mode matches its CPU reference; DJ mode's pictures unchanged | The blend test of [rack-program.spec](../../apps/playground/browser/rack-program.spec.ts); DJ mode's own GPU tests, unchanged and passing                                                                     |
| No beat found leaves the fade at the fader, and the Beat says why       | A program test of a beat-less track; a session test of a steady tone, whose Beat reads "No beat" and holds the fade at 0.5                                                                                    |
| A fresh rack, with no fade cable, is exactly phase 1's                  | Phase 1's tests unchanged and passing; a program test that, with no cable, the fader alone decides Main whatever the beat                                                                                     |
| The keyboard reaches, patches and works every new socket and control    | [rack-view.spec](../../apps/playground/browser/rack-view.spec.ts): 15 sockets by keyboard; Blend, Depth, Rate and Shape turned by keys                                                                        |
| Forced colours and reduced motion for every new part                    | The screenshots above; a program test that under reduced motion Pulse and Ramp swing                                                                                                                          |
| `bun run check` passes in full                                          | Passed on 9 December                                                                                                                                                                                          |

[Script](screenshots.mjs)
