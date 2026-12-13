# Plan: Rack view, phase 1

Status: done, 2026-12-09; approved the same day, with all three recommendations below. Phase 1 of [the Rack view](2026-12-08-rack-player-view.md).
Its bits and library changes are built: every part named below exists in
`@opsydyn/effect-knobs`.

## Summary

| Question       | Recommendation                                                                                                 |
| -------------- | -------------------------------------------------------------------------------------------------------------- |
| What ships     | A third view, Rack, beside Player and DJ: three screens over a rack of Track, Milk A, B and C, Mix and Outputs |
| Track          | Deck A of the running session, as DJ mode carries it. Switching views keeps the track and its place            |
| GPU            | One device for the Rack program, presenting to three canvases. Opened when Rack is first chosen, as DJ's is    |
| Rendering      | Pulled from the screens: only Milks that reach a screen are stepped, each once a frame                         |
| Order          | GPU first, then the measurement gate, then the view. The gate decides whether three Milks can run at once      |
| Not in phase 1 | Line in module, Mix's fade input, blend modes, saving a patch, Disco on Main                                   |

## How it fits the session today

- `first-light.ts` runs the Player's picture on its own graph session and canvas.
- `dj-session.ts` opens the DJ Program lazily, on its own canvas and device, through
  `openDjProgram` and `openGraphMixer`. `switchView` moves the canvas and resumes it.
- `openSurface` in `@mleko/webgpu` asks for a device per canvas. Three screens that share
  pictures need one device with three canvas contexts.
- `openGraphMixer.draw(view, a, b, mix)` already blends two pictures into any texture
  view, with each picture's own dissolve. Mix and each screen can be that same pass.

## Steps

Each step is one commit, with its tests, and leaves every existing check passing.

### 1. One device, several surfaces

In `@mleko/webgpu`, split `openSurface` into `openDevice` and `attachCanvas(device,
canvas)`. `openSurface` becomes the two together, so Player and DJ are unchanged.

- Tests: the existing browser suites pass unchanged. A new browser test opens one device,
  attaches three canvases, clears each to a different colour, and reads each back.
- Done when: device loss on the shared device fails every attached surface once.

### 2. The picture graph, as a plain function

`rack-graph.ts` in the playground. Given the cables and normals, it says what each screen
shows: a Milk, the Mix of two sources, or nothing. It also says which Milks are awake.

- Normals, as the design says:
  - Every Milk's audio from the Track.
  - Mix A from Milk A, and Mix B from Milk B.
  - Main from Mix, Monitor 1 from Milk A, and Monitor 2 from Milk C.
- Mix out into Mix's own input would loop. `patchStep` cannot know that, so the view
  refuses it and says why, and the cable stays in hand (decision 1, below).
- Property tests:
  - every awake Milk reaches a screen;
  - every Milk that reaches a screen is awake;
  - each Milk is stepped once however many screens show it;
  - no patch makes a loop.

### 3. The Rack program

`openRackProgram(screens, readers)` in the playground, beside `openDjProgram`. It is built
on step 1's device and generalises `openGraphMixer`:

- **Milks:** three Milk layers, each reading its audio source's PCM.
- **Mix:** composed by each screen that shows it, with the same pass DJ uses. As built,
  this needs no texture of its own.
- **Screens:** each screen presents its source to its canvas. Monitors present at their
  own size from the same textures.
- **Main's dissolve:** a change to what feeds Main dissolves over 450 ms from a snapshot of
  the outgoing picture. Monitors cut, and so does Main under reduced motion.
- **Sleep and wake:** a sleeping Milk is not stepped. On waking, its feedback history
  starts again.

Tests use a harness page in `apps/playground/browser`, with mixed-pixel readbacks as DJ's
tests do:

- each screen shows its source;
- Main dissolves while the monitors cut;
- a sleeping Milk's frame counter does not move.

### 4. The three-preset gate

Run DJ mode's 1080p long run on the step 3 harness, with three demanding presets all
reaching a screen. It records frame intervals and audio onset to GPU submission. The
numbers go in `verification/rack-view/RESULTS.md`.

- Pass: p99 frame interval no worse than DJ mode's 16.8 ms, and no audio drift.
- **Stop and ask** if three cannot hold that. The fallback in the design keeps three
  modules but lets only two run at once.
- Passed, 2026-12-09: ten minutes of three Milks at 1080p held a p99 and longest interval
  of 16.8 ms. [Results](../../verification/rack-view/RESULTS.md)

### 5. The Rack view

`rack-view.ts`, a component like `DjControls`, built only from library parts.

- **Screens:**
  - Main takes about three quarters of the width, with the two monitors stacked beside it.
    On a narrow window they drop below it, in a row.
  - Each screen is a glazed `Bezel` with a `Plate` under it.
  - A screen with no picture shows `NoSignal`.
- **Modules:**
  - **Track:**
    - the Player's `Sleeve`, transport keys, `Waveform` scrub and `Meter`;
    - an audio out socket;
    - a `Slot` for an MP3, and a `DropWell`.
  - **Milk A, B and C:**
    - the preset's name, and a `Lamp` that is lit while the Milk runs;
    - an audio in socket and a picture out socket;
    - a `Slot` for a `.milk`, and a `DropWell`.
  - **Mix:**
    - a `Fader` from A to B;
    - picture in sockets for A and B, and a picture out socket.
  - **Outputs:** picture in sockets for Main, Monitor 1 and Monitor 2.
- **Patching:** `Rack`, `Port`, `Cables` and `PatchList`, with kinds, kind colours and
  normals.
- Tests:
  - Unit tests cover the view's step: patching, refusals, drops and moving modules.
  - Playwright covers the keyboard path to every socket, and a drag to patch.
- Done, 2026-12-09, on the test scene `?scene=rack-view`. Seven unit tests and five
  browser tests pass: the keyboard and the pointer patch a socket and change a screen, the
  Mix refuses its own picture, and a dropped preset loads into a Milk but is refused on the
  Track. Checked in a wide window, a narrow one, and forced colours.

### 6. Into the session

Add Rack to `PlayerMode`, and a Rack case to `switchView`.

- The view's patch and fader drive the program.
- Its transport, track and preset loads use the session's own actions, as DJ's do.
- The Track module reads deck A, so a track that is playing keeps playing across Player,
  DJ and Rack.
- Leaving Rack pauses its program.
- Tests: a browser test plays a track, switches Player → Rack → DJ → Rack, and checks the
  playhead keeps moving, with no audio gap at the tap.
- Done, 2026-12-09. `rack-session.ts` opens the Rack the first time it is shown. Milk A
  opens on deck A's preset, and B and C on First Light. While the Rack shows, the Player's
  picture and the DJ Program pause, and each wakes as it was left. The Rack's transport,
  seek and track slot send the Player's own actions. The library gained a `rack` icon.
  A browser test plays a steady tone through Player, Rack, DJ and Rack, and its tap heard
  no silence longer than 20 ms. Made to drop 100 ms of audio, the test fails.

### 7. Files

- **Dropping:** an MP3 on the Track loads it. A `.milk` on a Milk loads it into that Milk.
- **Buttons:** each module also has a `Slot` to choose a file, as Player and DJ load them.
- **Refusing:** a file of the wrong kind is refused on that module, in words.
- **Failed loads:** a preset that fails to load leaves the module's previous preset
  running, and says so, as DJ mode does. `preset-load.ts` is reused.
- Tests: unit tests for the refusals; a browser test drops each kind of file.
- Done, 2026-12-09. A file chosen at a module's slot is refused as a dropped one is. The
  Milks' loads go through `preset-load.ts`, which now keeps any number of sides. A
  preset that is the wrong kind, over 256 KiB, or fails to compile leaves its Milk
  playing the last, and the slot and the status line say why. Browser tests drop each
  kind of file in the session, and choose a broken preset and an oversized one.

### 8. Phase 1 checks and pictures

Run the design's verification list. Take screenshots in dark, light and forced colours, at
desktop and narrow widths, and add them to the results.

- Done, 2026-12-09. Every item of the list is met, with what shows it, in
  [the results](../../verification/rack-view/RESULTS.md#phase-1-checked-against-the-design).
  The Mix now opens at its centre, so a fresh Main shows two pictures mixed, as the design
  says. Audio onset to picture in the Rack matches the Player's: median 10.8 ms, worst
  22.5 ms. There is no light colour scheme to show; asked for one, the rack is unchanged.

## Risks

- **Three Milks at 1080p.** This is the gate in step 4. It comes before the view, so a
  failure costs no UI work.
- **One device for three canvases.** Step 1 proves it before anything is built on it.
- **Moving a module mid-dissolve.** Cables carry their ports, but the screens don't move.
  Only the patch reaches the program, so a move changes nothing on a screen.

## Decisions, approved 2026-12-09

1. **Mix into itself.** Approved: the view refuses it, as a wrong kind is refused: the
   cable stays in hand, and the view says "Mix cannot take its own picture". Allowing it
   and showing nothing would leave a screen black with no reason given.
2. **Where the view lives.** Approved: the playground, beside DJ, with only general
   parts in the library. The Rack _story_ in the showcase stays as it is.
3. **The Track module's controls.** Approved: the Player's sleeve, transport, scrub and
   meter, without the Player's zoom, level and filter, which stay in Player. Rack is about
   the pictures.

## Done means

The design's verification list, run on the production build, with step 4's numbers in
`verification/rack-view/RESULTS.md`. `bun run check` passes in full.
