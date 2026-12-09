# Plan: Rack view, phase 3, keeping a patch

Status: approved, 2026-12-09, with all three recommendations below. Nothing is built. Phase 3 of
[the Rack view](2026-12-08-rack-player-view.md), after
[phase 1](2026-12-09-rack-view-phase-1.md) and [phase 2](2026-12-09-rack-view-phase-2.md).

## Summary

| Question        | Recommendation                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| What ships      | The rack kept between visits, modules added and removed, a Line in module, and Disco on Main           |
| What is kept    | The module order, which modules are in, the cables, every knob and selector, and each Milk's preset    |
| When            | As it changes, one rack, as the theme is kept today. A Reset rack button returns to a fresh rack       |
| Dropped presets | Kept with the rack, up to a size, so a visit comes back as it was left                                 |
| Adding modules  | A Modules list beside the Patch list: Add and Remove for Milk A, B and C, the Beat and the new Line in |
| Line in         | The Player's line input as a module with an audio output, so a Milk can follow the room                |
| Disco on Main   | As DJ mode's: Main fills the screen at full resolution, H hides its controls, Escape leaves            |
| Not in phase 3  | Named patches, sharing a patch, a fourth Milk, new module kinds beyond Line in                         |

## How it fits the code today

- **Kept choices.** `choices.ts` keeps short strings between visits through `RecallChoice`
  and `KeepChoice`, on whatever `KeyValueStore` is provided. Storage that is missing,
  refuses or holds something else is never an error: a recall answers null. The theme
  (`widmo/skin`) and the platter look (`widmo/dj/platter`) use it. The rack is one more
  key, `widmo/rack`, holding JSON, decoded through a Schema.
- **The rack's state.** The view's model holds the rows, cables, fader, blend, depth,
  rate and shape. The session already keeps the cables, blend, depth and beat across
  view switches, and hands them back to the program when it opens. Keeping them across
  visits is the same handing back, from storage instead of memory.
- **Arranging.** The library's `moveModule(rows, room, id, row, index)` places a module or
  refuses in words. A row's free units are filled with a `Blank` panel. Nothing adds or
  removes a module yet.
- **Absent pictures.** The graph already has a `Nothing` picture, for an input with no
  source. A removed module's sockets give `Nothing`, so a Mix input normalled to a
  removed Milk shows black, as an unpatched input would on hardware.
- **Line in.** `@widmo/audio`'s `openLineIn` opens an input the user plugs in, reads it as
  the analyser reads a track, and says why when it cannot (`Refused`, `NoInput`,
  `Unreadable`). The Player's line-in jack uses it from `first-light.ts`.
- **Disco.** DJ mode's Disco (`dj-session.ts`) puts the program surface in fullscreen,
  keeps a viewport presentation when fullscreen is refused, toggles its controls with H
  and leaves on Escape or when fullscreen ends. The Rack's follows the same shape.

## Steps

Each step ends with its checks passing and a commit, as in phase 2.

### 1. Library: adding and removing modules

- `addModule(rows, room, module, row?, index?)` and `removeModule(rows, id)` in
  `arrange.ts`, beside `moveModule`, returning an `Arrangement` that is `Moved` or
  `Refused` in words ("Row 2 has 4 units free; Line in needs 8.").
- A `ModuleList` component, as `PatchList` is: each module with its name, whether it is in
  the rack, and an Add or Remove button. Fixed modules show no button.
- Tests: property tests that adding then removing gives the rack back, that no row ever
  holds more than its room, and that a refused add changes nothing. A showcase story.
- Done, 2026-12-09. `addModule` and `removeModule` are in `arrange.ts`, with examples and
  property tests (remove then add gives the rack back, add then remove too, and an add is
  refused exactly when no row asked for has room); five mutants of them were each caught.
  `ModuleList` lists every module with its state and width, and an Add or Remove button
  but on fixed modules; focus stays on the row's button. It shares the patch sheet's look,
  now in `list-skin.ts`. The showcase's Rack story has it: a module taken out takes its
  cables and defaults with it, and a preset patches only what is in the rack. Two of the
  story's browser tests matched "Remove LFO" as "Move LFO", and counted module rows as
  cables; they now match names exactly and read the Patch region alone.

### 2. The rack's kept form

- `rack-keep.ts`: a Schema for the kept rack, with a version, and `keptRack` and
  `rackFromKept` between it and the view's model.
- Reading is forgiving, as recalling a choice is: an unknown module is left out, a cable
  the graph would refuse is dropped, a row that no longer fits is re-flowed, a value out
  of range is clamped. Anything unreadable gives a fresh rack, and the status line says
  the kept rack could not be read.
- Tests: a round trip of any rack gives the same rack; any JSON at all decodes to a rack
  the graph accepts (property tests, with fast-check's `json()`).
- Done, 2026-12-09. `rack-keep.ts` writes the rack as JSON, version 1, and reads it back
  as `Fresh` (nothing kept), `Unreadable` (not a kept rack) or `Restored`, with a list of
  what was mended in a few words each ("a second Milk A", "5 cables", "the Mix's fader").
  Modules that no longer fit go wherever there is room; a fixed module left out is put
  back; if the fixed ones cannot all fit, the modules take a fresh rack's places. A cable
  comes back only if pressing its output and then its input would patch exactly it now.
  The view now exports `rackShelf` and `rackRoom` for it. Property tests: any rack made by
  up to 30 removes, adds, moves and patches, with any knobs and presets, comes back exactly
  and unmended; any JSON at all, and any kept rack with any field replaced by anything,
  reads as a rack the Rack can show. Of eleven mutants, two survived at first: one check
  was redundant and is gone, and the other gained a case (two cables into one input).

### 3. Kept between visits

- The session keeps the rack after each change, and recalls it the first time the Rack
  opens. Its presets reload as each Milk wakes; a kept preset that no longer parses
  leaves its Milk on the default, and says so on the module.
- A Reset rack button, below the Patch list, returns to a fresh rack and keeps that.
- Storage that refuses: the rack works as before, and the status line says it is not
  kept.
- Browser tests: patch, turn the knobs, drop a preset, reload, and all of it is back;
  Reset; refusing storage; a corrupt kept value.
- Done, 2026-12-09. The session reads the kept rack as the view first mounts and opens the
  view on it (a new `opening` prop); the Rack's status line says what came back and what
  did not. It keeps the rack 250 ms after the last change, so a fader's sweep is written
  once, and at once as the page goes. The rack is kept as written, not wrapped as a choice
  is, so a value that is not JSON reads as unreadable, not as nothing. A kept preset that
  no longer opens leaves its Milk on the default. The modules, their widths and a fresh
  rack moved to `rack-shelf.ts`, so the kept form does not depend on the view. Reset rack
  is a new library `ListAction`, in the lists' look. Browser tests: patch, Blend and a
  dropped preset come back after a reload, and Reset clears them for good; refusing
  storage says so once and the rack works; a value that is no rack, and one partly wrong,
  each say what happened. Three mutants of the session were each caught.

### 4. Adding and removing modules

- The Modules list beside the Patch list, in the view, from step 1's component.
- Removing a module takes its cables with it, and the status line names them. Its
  normalled sockets give nothing: a Mix input shows black, a screen shows black, and the
  Patch list says what is missing.
- Removing a Milk sleeps it at once, as a Milk that reaches no screen already does.
- With room free, modules can now move between rows, by pointer, touch and keyboard.
- Tests: unit tests of the view's messages; browser tests of remove, add back, move into
  the freed room, and the keyboard path through the Modules list.
- Done, 2026-12-09. The side panel lists the modules under the patch, each with Add or
  Remove, but the Track, the Mix and the Outputs, which stay in. A module taken out takes
  its cables with it, and a cable held from it; its sockets can no longer be pressed, and
  its defaults give nothing, so a Milk out of the rack sleeps. One put back comes in where
  there is room, unpatched, with its defaults in force again. The graph, the patch step
  and the program each take the defaults in force (`normalsIn`) and the step the sockets
  in the rack (`socketsIn`), both from `rack-shelf.ts`. The rack is kept as it is, so a
  module taken out stays out after a reload. Unit tests cover taking out, putting back,
  refusing a fixed module, and the graph without Milk B; a browser test does it by
  keyboard across a reload. Six mutants were each caught.

### 5. Line in

- A Line in module, 8 units wide, not in a fresh rack. Its audio output can go to any
  Milk's audio input. Both rows of a fresh rack are full, so it goes where a module was
  removed; adding it to a full rack says which module to remove. A third row is not in
  this phase.
- The input opens when a cable from it first reaches a Milk, on that gesture, so the
  browser asks then. Refused, or no input, the module's lamp stays dark and it says why,
  in the Player's words. The cable stays, and the Milk hears silence.
- One input is shared with the Player's line-in jack: plugging either opens it once.
- Tests: a fake input (`getUserMedia` replaced in the page, as the Player's line-in tests
  do) driving a Milk; refusal; unplugging closes it once nothing listens.
- Done, 2026-12-09. `line-share.ts` shares one input among its holders: opened by the
  first to ask, joined by the next, let go of when the last lets go, and opened afresh
  after the device ends. The Player's jack and the Rack each hold it through the same
  `holdLine`, so plugging either opens it once. The session holds it while a cable from
  the Line in reaches a Milk, and lets go when the last such cable goes; a refusal keeps
  the cable, the Milk hears silence, and the lamp's name and the status line say why in
  the Player's words. The graph says what each Milk hears (the track, the line, or
  nothing), and the program reads each Milk's own source. The Line in cannot go into the
  Mix's fade. A kept cable from the Line in asks for the input as the Rack first opens.
  Tests: five unit tests of the sharing; unit tests of the graph and of adding the module;
  browser tests of a fake input driving Milk A, shared with the Player's jack and let go
  of when unpatched, and of a refusal. Five mutants of the session, program and sharing
  were each caught.

### 6. Disco on Main

- A Disco button on the Outputs module, under Main.
- Main fills the screen at full resolution; the monitors stop drawing, and a Milk that
  reaches only a monitor sleeps, so Main has the whole budget.
- An overlay with the Mix fader, the Blend selector and Leave, hidden with H; Escape or
  leaving fullscreen returns to the rack, with focus back on the Disco button.
- Tests: browser tests of entering, H, Escape, a refused fullscreen keeping the viewport
  presentation, and Main's size in Disco; a GPU timing check that sleeping monitors save
  their time.
- Done, 2026-12-09. The Outputs carry a Disco key. Main's glass is fixed over the whole
  window, and asks for fullscreen; a page that refuses it keeps Disco in the window. The
  glass keeps its place in the page, so its canvas is never moved, and the rest of the
  Rack is put away, so no control is there twice. Over Main: a Rack key back, a key to
  hide the controls (H), and the Mix's fader and Blend, the same state as the module's.
  Escape, the Rack key, leaving fullscreen or leaving the view end it, and focus goes back
  to the Disco key. The program draws only Main in Disco, and only the Milks Main reaches
  (`onMain` in the graph) step. Stats count each screen's frames; the timing check of the
  plan became that count: in Disco Main draws, the monitors and a Milk on a monitor alone
  do not. The program's own check that the monitors do not draw in Disco is backed by the
  page, which hides them; a mutant removing it survives for that reason. Browser tests
  ran six times each without a failure; three other mutants were each caught.

### 7. Phase 3 checks and pictures

The list below, with screenshots of a rack with Line in added and a Milk removed, and of
Disco, in every look and at both widths, added to `verification/rack-view/RESULTS.md`.

- Done, 2026-12-09. Twelve screenshots, in `verification/rack-view/screens/phase-3/`,
  and the list, in RESULTS.md. The first set showed a long cable between two sockets at
  the rack's foot hanging out over the page; the library's rope gained a floor, and a
  browser test holds it.

## Done means

- A reload brings back the rack as it was left: modules, order, cables, knobs, selectors
  and presets. Reset gives a fresh rack.
- Storage that refuses, is full or holds nonsense never stops the Rack, and says so.
- Any module but the Track, Mix and Outputs can be removed and added back, by pointer and
  keyboard, and its cables go with it.
- A Milk can follow the line input, and a refusal says why without breaking the rack.
- Disco shows Main alone at full resolution, and the monitors cost nothing meanwhile,
  measured.
- A fresh rack, never changed, is exactly phase 2's.
- Forced colours and reduced motion for every new part.
- `bun run check` passes in full.

## Decisions, approved 2026-12-09

1. **How the patch is kept.** Recommended: automatically, one rack, as the theme is, with
   Reset rack to start again. There is nothing to remember to press, and it matches how
   the playground keeps every other choice. The alternative is named patches with Save
   and Load: more useful for a performer with several set-ups, but it needs naming,
   listing and deleting, and is better as its own phase.
2. **Dropped presets.** Recommended: keep each dropped preset's text with the rack, up to
   256 KB each, so a visit comes back exactly as it was left. Browser storage holds about
   5 MB, so three presets fit easily; one over the limit is kept by name only, and its
   Milk returns to the default with a note. The alternative keeps names only, so every
   dropped preset must be dropped again after a reload.
3. **Line in in this phase.** Recommended: yes. Adding modules is hollow if the only
   modules to add are the ones just removed, and the design lists Line in as a module.
   The input already exists in the Player. The alternative is to ship adding and removing
   with the existing modules only, and bring Line in later.

## After phase 3: a cathode-ray screen

Asked for on 2026-12-09, to follow phase 3. Add to the library a cathode-ray screen that
looks like an old television: curved glass in a deep housing, with the knobs and grille of a
set. The pictures behind it look as one shows them: scanlines, a phosphor mask, bloom,
a little barrel distortion, a vignette, and a warm-up glow when it comes on. The goal is
to give the Milks' pictures a strong retro feel.

Likely split, to be planned before any of it is built:

- **The housing**, in `@opsydyn/effect-knobs`, as a bit beside `Bezel`: the cabinet, the
  curved glass and its reflections, drawn once and used wherever a screen is shown.
- **The picture**, as a last pass in `@widmo/webgpu`, so the effect is drawn on the GPU
  over whatever reaches the screen, at its own size.
- **Where it shows**: a look a screen can be switched to, on Main, the monitors, or both.
  Under reduced motion there is no flicker or roll, and in forced colours the plain
  picture shows.
