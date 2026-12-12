# Plan: a modular rack for effect-knobs, phase 1 (silent)

Status: proposed, 2026-12-08. Nothing is built or installed.

## Summary

| Question         | Recommendation                                                                                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Goal             | Prove the hard part of a modular synth, patching, as library parts and a showcase story that makes no sound                                        |
| New parts        | `Port`, `Cables`, `PatchList`, `SynthPanel`, `Rack`, `EnvelopeCurve`, `ResponseCurve`, and three pure modules: `rope.ts`, `patch.ts`, `arrange.ts` |
| Moving modules   | In phase 1 (agreed 2026-12-08). A module moves by its title strip only, or by a keyboard move key, so knob drags inside it never move it           |
| Who owns a patch | The caller, as with `Jack`: the library reports that the user wants a cable from here to there, and draws whatever patch list it is given          |
| Rope physics     | Verlet points in typed arrays, an imperative hot loop, tested as pure functions; reduced motion draws a still sag                                  |
| Drawing cables   | One SVG over the rack; a mount writes the paths each frame, so the frame loop does not re-render the view                                          |
| Keyboard         | Pick an output, pick an input, Escape to cancel; a patch list a screen reader can read and unpatch from                                            |
| Sound            | None in this phase. The library stays visuals and controls only                                                                                    |
| New dependencies | None. `fast-check` and Playwright are already in the workspace                                                                                     |

## Change contract

In scope, in this order:

1. `rope.ts`, `patch.ts` and `arrange.ts`: pure functions, with unit and property tests.
2. `Port`: a patch point that is an output or an input. It shares `Jack`'s drawn parts;
   `Jack`'s behaviour and tests do not change.
3. `Cables`: the overlay that measures where each port sits and draws each cable.
4. `PatchList`: the patch as a readable list with an unpatch button per cable.
5. `EnvelopeCurve` and `ResponseCurve`: display-only curves with pure path functions.
6. `SynthPanel`: a module face built on the existing `Panel` faceplate, as a view function.
7. `Rack`: lays panels out in rows and lets the user move them, by pointer or keyboard.
8. A showcase "Rack" story with silent modules built only from library parts, its usage
   example and its docs row.

Out of scope: any sound; adding or removing modules from the rack; saving or loading a patch; MIDI; a live scope; sequencer timing; more than one cable into
one input; user-picked cable colours beyond what the caller passes.

Rules this keeps: the library stays brand-free, so no product or trademark names on
modules (no drum-machine model numbers), and nothing is copied from the post that
prompted this, neither its look nor its module names. No ternaries in the library; hot
loops stay imperative; every new control gets tests and a showcase story.

Done means: `bun run check` passes; the story patches and unpatches by mouse, touch and
keyboard; modules move by pointer and keyboard, and a knob drag inside a module never
moves it; cable ends land on their ports after the window is resized or a module moves; the
hardware touches below are present, and the measurable ones are tested; a browser test
proves the keyboard path end to end; reduced motion stops all animation once the cables
are drawn; and screenshots of the story at four sizes, plus one in forced colours, are
shown to the user.

Stop and ask if: 24 cables cannot hold a frame under 4 ms in Chrome.

## Hardware, not a toy

Agreed 2026-12-08: the rack must feel like studio hardware, and the small touches are the
point. Each part below takes its share of these. Where a touch can be measured, it gets a
test.

The rack follows the common 3U modular format, named only by its numbers: panels 128.5 mm
tall, widths in units of 5.08 mm.

Things that would make it a toy, and are ruled out:

- springy, rubber-band motion;
- glow for its own sake;
- neon or saturated colour;
- anything that floats without weight;
- random variation that changes on every redraw.

### Panels

- **Proportions:** every panel keeps the format's height-to-unit ratio at any size.
- **Rails:** rails run above and below the panels, with their slotted mounting holes.
- **Blanks:** a gap left in a row is filled with a blank panel, not shown as an empty
  hole.
- **Screws:**
  - screws sit in the corners;
  - each slot has its own angle, as real screws are never driven to the same angle;
  - the angle is seeded from the module's id, so it never changes between redraws.
- **Edge:** the panel's edge shows a thin bevelled lip of aluminium.
- **Legends:**
  - printed like silkscreen, small and condensed, on one baseline per row;
  - a hairline links each jack to its legend where the layout needs it.
- **Outputs:** an output's legend is printed reversed, light in a filled box, as studio
  users expect. Inputs sit above outputs.
- **Placing a module:**
  - a module drops onto the unit grid;
  - lifted, it slides forward a little, its shadow growing, rather than floating free.

### Ports

- **Jack:** each port is shaped like a 3.5 mm jack, with a hex nut and a washer.
- **Plug:**
  - each plug has a ribbed boot in its cable's colour;
  - it seats with the click and haptic nudge `Jack` already has.
- **Stacking:** several cables from one output stack their plugs one into the next, as
  stackable cables do. They do not overlap at one point.
- **Lamp:** each port's lamp shows level, not just on and off.
  - Control signals light green when positive and red when negative.
  - Audio lights by level alone.

### Cables

- **Weight:**
  - cables are heavy and soft: a dropped cable settles in about a second with one small
    sway, and does not bounce;
  - done 2026-12-08: `rope.ts` is tuned to that, and tests drop cables of 150, 400 and
    700 px and check that each settles in 0.3 to 1 s, sways past rest by 1% to 15% of its
    fall, and crosses rest no more than twice. As tuned, they settle in 0.45 to 0.6 s with
    a 2–3% sway.
- **Standard lengths:** patch cables come in standard lengths. `Cables` knows the rack's
  scale, so it can cut each cable to the shortest standard length that reaches, rather
  than to the span plus slack.
- **Strain relief:** a cable leaves its plug straight out for a short length before it
  bends, as a moulded boot holds it.
- **Size:** a cable is drawn about as thick as a real patch cable beside its jack, and
  scales with the rack.
- **Look:**
  - matte, with one soft highlight along its length;
  - a soft shadow falls on the panels behind it.
- **Colour:** colours come from a muted palette of real cable colours: black, grey, white,
  red, orange, yellow, green, blue and purple.
- **Order:** the newest cable hangs on top, and a lifted cable comes to the top.

### Displays and controls

- **Screens:** the envelope and filter curves sit on a screen with a fixed graticule. The
  filter's frequency axis is logarithmic, labelled at 100 Hz, 1 kHz and 10 kHz, and values
  carry their units.
- **Bipolar knobs:** an attenuverter has a centre detent, and its arc lights from the
  centre.
- **Stepped controls:** these stop on their steps, as on hardware.

## 1. The pure parts

### `rope.ts`: cable physics

Built and tuned 2026-12-08, as `packages/effect-knobs/src/rope.ts` with 14 tests. As
built:

- A cable is 16 points between two pinned ends, in `Float64Array`s of positions and
  previous positions.
- It steps in fixed 8 ms slices, carrying any leftover time to the next frame, so a rope at
  rest stays at rest whatever the frame rate. Frames are capped at 64 ms.
- Each slice moves the points by Verlet integration under gravity of 20,000 px/s², real
  gravity at about 2 px to the millimetre. The first tuning used 1,800, which made cables
  drift down as if under water.
- Damping comes from two places:
  - air takes 9% of each point's speed every slice;
  - the cable's own stiffness draws each point's speed 90% of the way towards its
    neighbours' average. This stills the small wiggles while the whole cable still swings.
  - Air damping alone either rang for up to eight crossings or crawled; it could not give
    one sway.
- Then 32 passes pull neighbouring sticks back to their length, alternating direction.
  With fewer, cables stretch under real gravity.
- The cut length is the straight distance plus 12%, plus 60 px, so even ports side by side
  are joined by a cable that droops. A shorter minimum also stretched under real gravity,
  up to 4.5%. Every case measured now stretches under 2%.
- `ropeStep(rope, from, to, delta)` works in place and returns how far its furthest point
  moved, so the overlay can stop asking for frames.
- `ropeSag(from, to)` is the still shape for reduced motion. It bows a near-vertical cable
  to one side, leaning towards the far end, so it hangs as a loop rather than folding onto
  itself.
- `makeRope(from, to)` starts from the sag and settles invisibly before it is drawn, so a
  loaded patch does not swing.
- `ropePath(points)` gives a smooth SVG path, rounded to a tenth of a pixel.
- An earlier limit, a twitch on cables over about 3,000 px, went away with the retune: a
  2,000 px vertical cable now holds still.

Tests, written first:

- Properties: both ends stay pinned exactly; after enough steps with fixed ends, the rope
  comes to rest and its total length stays within a tolerance of its rest length; no
  point ever becomes `NaN` or infinite, whatever the ends and `delta`; the sag's lowest
  point is never above both ends.
- Units: moving one end moves the rope towards it; a capped `delta` moves the rope no
  further than the cap allows.

### `patch.ts`: what the user is doing

Built 2026-12-08, as `packages/effect-knobs/src/patch.ts` with 15 tests. A small state
machine that `Port` and `Cables` will share. Where the pointer is belongs to `Cables`, so
there is no separate dragging state. As built:

- **Holds:** `Idle`, or `Holding { end }`, which may be either end of a cable.
- **Moves:** `Press { port }`, which a pointer let go over a port also sends;
  `Cancel`; and `Unpatch { port }`.
- **Events:** `Patched { from, to }` and `Unpatched { from, to }`, for the caller to apply.
  `applyPatch` applies them for a caller that keeps a list of cables.
- **Pressing with nothing held:** a patched input lifts its cable, still held by its output.
  Any other port starts a cable, and a cable may start from either end.
- **Pressing with a cable held:** its own port puts it down; a port of the same kind swaps
  the held end; a port of the other kind joins the cable.
- **Rules:** a cable always runs from an output to an input. An output may feed several
  inputs. An input takes one cable: joining to one that is already patched unpatches the
  old cable first and says what it replaced.
- **Unpatching:** `Unpatch` on an output removes every cable from it.

Tests, written first, as properties over random sequences of moves:

- No event ever joins two outputs or two inputs.
- A cancel always returns to `Idle` and emits nothing.
- Replacing an input's cable emits the unpatch before the new patch.
- The words announced for each move name both ends.

## 2. `Port`

Built 2026-12-08, as `packages/effect-knobs/src/port.ts` with 9 tests, exported from the
library. It is a button, so it takes focus and works from the keyboard. It reports what
the user wants; `patch.ts` decides what that means.

- **Props:**
  - `id`, which the overlay finds as `data-port`;
  - `label`, e.g. "Filter in";
  - `direction`: `Out` or `In`;
  - `joined`: the labels at the other ends of its cables;
  - `plugs`: each cable's colour;
  - `held`: the cable end the user holds, if any, as `{ id, direction }`;
  - `level` from -1 to 1, and `kind`: `Audio` or `Control`;
  - `feedback`.
- **Events:** `Pressed` (a click, Enter or Space), `Cancelled` (Escape) and `Unpatched`
  (Delete or Backspace). Other keys, Tab included, are left alone.
- **Name:** its label, then what it is joined to, as a person would list it, e.g.
  "Oscillator out, joined to Filter in and Amp in".
- **Holding:** while a cable is held, `aria-pressed` is true on the held end and false on
  every other port. A port of the other direction is marked as able to take it.
- **Seen face-on, not from the side:** `Jack` is drawn from the side, so its skin could not
  be shared as the plan first said.
  - **What is shared:** only what is truly common moved into `sockets.ts`: the turned-metal
    finish and the signal floor. `Jack`'s 10 tests pass unchanged.
  - **The socket:** a lathe-ringed washer; a hex nut, each flat lit on its own from above
    left; the threaded bushing; the bore.
  - **The plug:** seen end-on, a ribbed matte boot in its cable's colour with one soft
    highlight and the cable leaving its centre. It comes in from in front, larger and
    fainter, and seats flush with `Jack`'s spring and click.
  - **Stacked plugs:** each sits on the back of the last, nudged down and right so its
    edge shows.
  - **The LED beside it:** dark tinted glass until driven. It lights green by level, or red
    for a control signal below zero.
- **Markings:** the held end's bore and an accepting port's washer get a fine accent ring,
  and nothing glows.
- **Size:** at least 24 by 24 CSS pixels.
- **Checked in Chrome:** the first look caught two faults, both fixed.
  - **Red lamp lit green:** the lamp, bore and washer did not carry their own state, which
    pleat's conditions need. A test now covers it and fails without the fix.
  - **Nut lighting:** the nut's lighting cut across its flats.

## 3. `Cables`

The overlay over the whole rack. It draws every cable and the one being dragged.

- **Props:** `patch` (a list of `{ from, to, colour? }`), `held` (the cable being dragged,
  if any), and `label`.
- **Measuring:** a mount finds each port inside the rack by its `id`. It measures them only
  when something changes, not every frame: a resize, a scroll, or the patch changing. The
  ports' centres are kept in a cache, because reading layout every frame would force the
  browser to lay the page out each frame.
- **Drawing:** the same mount runs the rope loop and writes each path's `d` attribute
  directly, so the frame loop never re-renders the view. It stops requesting frames when
  every rope is at rest and starts again on the next change. The spike proved this
  (section 10, step 4); the shape to build on:
  - the view renders an empty `h.svg` with `.onMount(CablesMount({ cables, layout }))`;
  - the mount is `Mount.make`, and owns the `<path>` children itself;
  - it finds ports by `data-port` within the svg's parent, measured against that parent;
  - setup and teardown sit in `Effect.acquireRelease` inside `Effect.scoped`: a
    `ResizeObserver` on the rack, and the animation frame;
  - `Stream.runForEach(changes, …)` takes new cables and re-measures on the next frame;
  - `Rack` passes a `layout` number that changes whenever a module moves, because a moved
    port changes nothing the overlay's own size would report.
- **Pointer:** pressing an output and dragging pulls a loose cable whose free end follows
  the pointer, with pointer capture. Releasing over an input joins it; releasing anywhere
  else cancels. Dragging a plugged end off an input unpatches it, or moves it to another
  input.
- **Not in the way:** cables ignore the pointer, so the knobs under them keep working.
- **Colour:** each cable is drawn in the colour the caller gives, falling back to the
  library accent. In forced colours, cables are drawn in the system's text colour.
- **Reduced motion:** cables are drawn in their still sag shape and never animate.

**Built, in `cables.ts`: drawing, dragging, then forced colours.** Where it differs from
the plan above:

- **Forced colours, more than the text colour alone:** Chrome does not force SVG strokes,
  so a near-black cable vanished on a black page. Chrome does keep the panels' textured
  backgrounds, so a cable in `CanvasText` alone would fade over the light panels.
  - Under `(forced-colors: active)`, `cableLayer(svg, { reduced, forced })` draws each
    cable in `CanvasText` over a `Canvas` casing twice its width, lying along it.
  - The cable in hand is drawn in `Highlight`. Its plug is a `Canvas` disc with a
    `CanvasText` rim and bore.
  - There is no sheen, blur or shading.
  - The mount reads the media query, and draws afresh when it changes, as for motion.
  - Two happy-dom tests and one Chrome test cover it. Six mutations were tried, and all
    are caught.
- **Seen in Chrome, not yet fixed:** in forced colours the modules fall apart. Knob bodies
  vanish, ports shrink to dots, and light ticks sit on light panels. That is for
  `SynthPanel`, `Knob` and `Port`, not `Cables`.

- **Shape:** `cableLayer(svg, { reduced })` is a plain drawing object with `set`,
  `measure`, `frame` and `clear`. It is tested in happy-dom without a frame loop
  (`cables.dom.test.ts`). The `Hang` mount runs it on animation frames, and `Cables` is the
  component around that mount.
- **Props:** `cables` and `layout`. There is no `label`: the overlay is `aria-hidden`, and
  the patch is read from the ports' names and `PatchList`.
- **Measuring:** ports are measured every frame while the loop runs, not only on change.
  A port can move during a swing or a module drag, and the loop stops at rest, so a still
  rack reads no layout at all. Revisit this if 24 cables miss the 4 ms budget.
- **Colour:** the fallback is matte black (`#1d1e21`), the colour of most patch cables,
  not the library accent.
- **Hardware touches done:**
  - each cable drops straight out of its plug (45% of the port's size) before it bends;
  - thickness is 14% of the port's size, never under 2 px;
  - one soft highlight along the top;
  - one blurred shadow layer under every cable;
  - the newest cable hangs on top.
- **Checked in Chrome** with real `Port`s nested in panels:
  - cable ends land on the port centres to 0 px, before and after a module moves;
  - nothing is written to the page at rest, and the loop restarts when a module moves;
  - under reduced motion the cables hang still.
- **Mutations:** nine targeted mutations were all caught. They removed the boot drop,
  ordering, removal, reduced motion, shadow order, rack-relative measuring, the hairline
  floor, scaled width, and rope reuse.

**Dragging, built second.** A drag is not new patch logic: it is a press where the cable is
picked up and a press, or a cancel, where it is let go. `Cables` emits `CablesEvent`
`Pressed { port }` and `Cancelled`, in the same words `Port` uses, and the caller runs both
through `patchStep`.

- **Gesture:** `dragStep` is pure and tested on its own.
  - A press that travels under 6 px is a click, and is left to the port. This is what keeps
    a port from being pressed twice.
  - At 6 px, the cable is picked up. The rack then captures the pointer.
  - Letting go over a port presses it. Letting go anywhere else, or losing the pointer,
    cancels.
  - The click the browser sends after a drag is swallowed.
  - With a cable already held from a click, no drag starts: the next click is the port's.
  - A second finger is ignored.
- **The cable in hand:** the `held` prop gives its port and colour.
  - It hangs from its port to the pointer, above every other cable.
  - Its shadow falls further, because it is lifted.
  - Its plug has the same lit back as a seated plug, and it hangs from the plug's boot.
  - With no pointer over the rack, as from the keyboard, the plug hangs beside and below
    its port.
- **One cable, not two:**
  - A cable lifted out of an input becomes the cable in hand.
  - The cable in hand, put into a port, becomes that cable.
  - Either way the rope is handed over, turned end for end when needed, so nothing jumps.
  - Hanging the cable in hand from its boot is what keeps a lift still. Easing the rope's
    length was tried as well, and was not needed.
- **For `Rack`:** while a cable is held, the port it is held by must show its plug. `Port`
  gets that from its `plugs` prop, and `Rack` must add the held cable's colour to it.
- **Checked in Chrome**, wired to `patchStep` and `applyPatch`:
  - a drag makes a cable, with exactly two presses;
  - click-to-click works, also with exactly two presses;
  - a cable lifted from an input and dropped on another input moves there;
  - a cable dropped on bare panel is taken out;
  - a cable dragged out and back to its own port is put down;
  - a 3 px wobble stays a click;
  - Enter and Escape from the keyboard hold and put down;
  - no plug is left behind, and there were no errors.
- **Mutations:** thirteen were made against dragging; all are caught. Two survived at first
  and showed weak tests: the 6 px edge was not pinned, and the drop test ran no physics
  step, so a rope that was not turned went unnoticed. Both tests now catch them.

## 4. `PatchList`

The whole patch as a list, for anyone who would rather read it than trace cables.

- Each row reads "Oscillator out to Filter in" and carries an Unpatch button.
- It is the path a screen reader uses to review and change the patch. The showcase shows
  it beside the rack, and it can also be tucked behind a button.

**Built, in `patch-list.ts`.**

- **Props:** `cables` (the same `{ from, to, colour? }` as `Cables`), `ports` (`{ id, label }`,
  to name each end), and an optional `label` (default "Patch").
- **Event:** `PatchListEvent.Unpatched { from, to }`, the shape `applyPatch` takes. The list
  takes nothing out itself: the owner does, and passes the patch back.
- **Reading:**
  - It is a region named "Patch", holding a list in patch order.
  - Each row reads "Oscillator out to Filter in". On screen the "to" is a drawn arrow, and
    the spoken "to" is visually hidden.
  - Each button is named "Unpatch Oscillator out from Filter in", in the patch rules' words.
  - A port with no label is called by its id.
  - With nothing patched it says "No cables.", with no empty list to wander into.
- **Focus:** when a row's cable comes out, focus moves to the row that takes its place, then
  the row before it, then the list itself. It never falls back to the page, and the list
  shows a focus ring when focus lands on it.
- **Look:** each row has a swatch in its cable's colour, lit like a plug's back, with a faint
  rim so a matte black cable still shows on a dark panel.
- **Checked:**
  - focus was tested inside a real owner, and in Chrome from the keyboard;
  - Chrome's accessibility tree reads as above, with no errors;
  - ten targeted mutations were made, and all are caught.

## 5. `EnvelopeCurve` and `ResponseCurve`

Display only, each a `role="img"` SVG whose name says the values in words.

- **`EnvelopeCurve`:**
  - takes attack, decay, sustain and release, and an optional playhead;
  - a pure `envelopePath` draws the shape;
  - its name reads e.g. "Envelope: attack 10 ms, decay 200 ms, sustain 60%, release 400 ms".
- **`ResponseCurve`:**
  - takes decibel values at log-spaced frequencies from 20 Hz to 20 kHz.
  - A sound engine fills them from `BiquadFilterNode.getFrequencyResponse`, which is exact.
  - For callers with no audio, such as the silent story, the library also exports a pure
    `idealResponse(mode, cutoff, resonance, poles)`.

Tests: the path functions keep their ends and corners where the values put them
(properties), and the names round their numbers the way the rest of the library does.

**Built, in `envelope.ts`, `response.ts` and `graph.ts`.**

- **Shape:** both are view functions, as `Lcd` and `Meter` are, not components: they only
  display and keep no state. `graph.ts` is the small screen they share: the library's
  recess, a faint graticule, and a trace in the display's ink that bleeds a little light.
  `ink` sets its colour.
- **`EnvelopeCurve(h, { envelope, playhead?, label?, ink? })`:**
  - stages bend as an analogue envelope's do, as a capacitor charges and drains: the attack
    is concave, and the decay and release fall away exponentially;
  - each timed stage is as wide as the log of its time, so a 2 ms click and a 4 s swell both
    read; the sustain is held for a fixed 22% of the width;
  - faint lines mark where each stage hands over; the playhead is a lit dot on the curve;
  - its name reads e.g. "Envelope: attack 10 ms, decay 200 ms, sustain 60%, release 400 ms".
- **`ResponseCurve(h, { response, measured?, label, ink? })`**, as decided:
  - `response` is the main line; `measured` is a faint trace behind it;
  - `idealResponse(filter)` works the line out from the classic analogue designs: two poles
    as a state-variable filter, four as a transistor ladder, which loses bass as resonance
    rises, as the real circuit does;
  - the scale runs from +18 to -48 dB, with grid lines at 100 Hz, 1 kHz, 10 kHz and 0 dB;
  - a deep cut falls off the bottom of the screen, as on an analyser, instead of running
    along the edge;
  - `filterName` names it, e.g. "Low-pass filter, 24 dB per octave, cutoff 1.2 kHz,
    resonance 40%".
- **Checked:**
  - properties: an envelope always starts and ends at silence, with its corners exactly
    where its values put them; a response is finite for any input;
  - the slopes, the -3 dB point, the resonant peak and the ladder's bass loss are checked
    against the filter maths;
  - looked at in Chrome, with no errors;
  - mutations: 27 were made, and all are caught. Three survived at first: a guard that
    proved to be dead code was removed, and cases for a 0 Hz input and an unusable cutoff
    were added.

`Waveform` is not a scope: it draws a whole track's loudness as a seek bar. A live scope
is a phase 3 part.

## 6. `SynthPanel`

Found 2026-12-08: the library already has a `Panel` in `surface.ts`, a faceplate that
gives everything on it a finish and colourway, used by the deck and the showcase. The
rack's module face is `SynthPanel` (agreed 2026-12-08), built on that `Panel` rather than
replacing it.

A module's face, made as a view function like `Legend`, because it keeps no state.

- **Props:** a title, an optional subtitle, a width in rack units, the existing surface
  finish and colourway, and optional screws.
- **Contents:** the caller's controls and ports go inside.
- **Scaling:** container units, like the rest of the library.
- **Title strip:** the panel's title strip is the only place a pointer can pick the module
  up, and it carries the module's move key (see `Rack`).

### Built

Built 2026-12-08, as `packages/effect-knobs/src/synth-panel.ts` with 10 tests, exported
with `panelUnits` and `rackUnit`. As built:

- **On `Panel`:** `SynthPanel` is `Panel` with a module's face styled over it, so its name,
  finish and colourway work as they do on a desk. `surface.ts` is unchanged.
- **Size:** `width` is in units, rounded to a whole number from 1 to 168. The face is
  `width × --rack-unit` wide (15px if nothing sets it), with an aspect ratio of
  `units × 5.08 / 128.5`. `Rack` sets `--rack-unit` to fit its rows.
- **Units, a change from the plan:** the face's own parts are sized in millimetres drawn
  from `--rack-unit`, not in container units. A face's container units are its parent's,
  and inside it they measure the content box, which is smaller by the padding. Chrome
  showed both: the screws came out 15px, not 17px. The face is still a container, so the
  caller's controls can use container units for the room between the strip and the
  bottom screws.
- **Screws:** M3 cross heads, 5.4 mm across, 3 mm from the top and bottom edges and
  7.5 mm in, or on the middle line of a narrower panel.
  - Two screws on the left below 10 units; four from 10 units up.
  - Each cross is turned to its own angle, from a hash of the title. The angles are
    the same on every redraw, and no two on one panel match.
  - `screws: false` leaves them off. They are hidden from screen readers.
- **Title strip:** marked `data-rack-grip`, so `Rack` knows where a press may pick the
  module up. It holds the printed title, the subtitle, and `grip`: any child the caller
  passes, which `Rack` will fill with its move key. The cursor is a grab hand only when
  there is a grip.
  - The title is hidden from screen readers, as the face is already named for it.
- **Title size, found in Chrome:** "Mult" on 2 units was cut to "MU". `titleSize` prints a
  title at 4.2 mm, or smaller where the panel is too narrow, as narrow modules do.
  - Measured on the engraved face, a capital is up to 0.85 em across, for a wide M.
    `titleSize` allows 0.92 em.
  - It keeps 2 mm clear at each side: the 1.6 mm margin, and 0.4 mm for the edge.
- **Mutations:** 20 tried, all caught. They covered the screw count, the angle spread and
  hash, rounding and clamping, the title cap, edge and advance, the grip attribute and
  placement, screw and title hiding, the aspect ratio, width, units, colourway, subtitle,
  and the screws' default.
- **Chrome:** four modules on a 16px unit were checked: 8, 12, 8 and 2 units, in Graphite,
  Cream, Teal and Silver. They held knobs, ports and both curve screens.
  - Every face is 404.7px tall, which is 3U exactly.
  - Screws are 17px, at 7.5 mm and 3 mm.
  - No title overflows. Nothing logged an error except a missing favicon.

## 7. `Rack`

Lays the caller's panels out in rows and lets the user move them. As with the patch, the
caller owns the order: `Rack` reports that the user wants a module somewhere else, and
draws whatever order it is given.

- **Props:** `rows`, each a list of module ids with their widths in rack units, and the
  width of a row in units.
- **Event:** `Moved { id, row, index }`.
- **Pointer:** a press on a panel's title strip, then a drag, lifts the module. Other
  modules open a gap where it would land, and release drops it there. A press anywhere
  else in the panel belongs to the control under it, so turning a knob never moves the
  module.
- **Keyboard:** the title strip holds a move key, a button named e.g. "Move Filter".
  - Enter lifts the module.
  - The arrow keys move it: left and right within its row, up and down between rows.
  - Enter drops it, and Escape puts it back where it was.
  - A live region says where it is, e.g. "Filter, row 2, position 3 of 5".
- **Fitting:** a row never holds more units than it has room for. A move that would
  overflow a row is refused, and the reason is announced.
- **Cables:** after a move, `Cables` measures again and the ropes swing to the new ports.
  Under reduced motion they are redrawn in their still shape.

### `arrange.ts`: the moving rules

Built 2026-12-08, as `packages/effect-knobs/src/arrange.ts` with 16 tests. As built:

- **`moveModule(rows, room, id, row, index)`:** returns `Moved { rows }`, or
  `Refused { reason }` with words to announce, e.g. "Row 1 has 18 units free. Sequencer
  needs 20." An index past the end of a row puts the module last.
- **`nudgeModule(rows, room, id, nudge)`:** the arrow keys.
  - Left and Right swap the module with its neighbour.
  - Up and Down move it to the gap in the next row nearest where it stood, measured in
    units.
  - At an edge it refuses with words, e.g. "Oscillator is first in row 1."
- **`unitsFree(row, room)`:** how many units a row has left, which also tells the rack how
  wide a blank panel to draw.
- **`placeOf(rows, id)`:** the live region's words, e.g. "Mixer, row 2, position 2 of 3."
- **Properties tested:**
  - a move never loses or adds a module, or overfills a row;
  - the module lands where it was asked, or last in that row;
  - moving it back restores the order;
  - a step left is undone by a step right.
- **Added with `Rack`:** `findModule(rows, id)`, exported for the gesture rules.

### Built

Built 2026-12-08, as `packages/effect-knobs/src/rack.ts`, with 18 tests in `rack.test.ts`
and 6 in `rack.dom.test.ts`. The library exports `Rack` and `RackEvent`, and from
`arrange.ts`, `Arrangement`, `moveModule`, `placeOf`, `unitsFree`, `RackModule` and
`RackRows`.

- **Shape, a change from the plan:** a component's slots are named when it is defined, so
  a component cannot hold one face per module. Instead `Rack` is a view function, as
  `SynthPanel` is:
  - It is called as `Rack(h, { rows, room, label?, onMoved }, face)`.
  - `face(module, grip)` draws each module; pass `grip` to `SynthPanel`, which puts it in
    the title strip.
  - Inside, it places a small component of its own, `RackHand`, which is not exported.
    `RackHand` holds the live region and the mount, and sends `Moved` through `onMoved`.
  - The caller makes the move with `moveModule` and sends the rows back. The public name
    is still only `Rack`.
- **Moves are real, not a preview:** each arrow key, and each time a dragged module's
  middle passes a neighbour's, sends `Moved`. The caller's rows change, and the rack opens
  the gap by drawing the new order. Escape, or a lost pointer, sends `Moved` back to where
  the module started. So a caller that saves every order will also save the steps along
  the way.
- **Rules, as a plain function:** `rackStep(grip, touch, rows, room)` decides every
  gesture.
  - The grip is Idle, Pending, Dragging, Lifted or Spent.
  - It returns the rows after the touch, and any move, words to say, a swallowed click,
    a pointer capture, or a key taken from the page.
  - `dropIndex` puts a dragged module before every neighbour whose middle its own middle
    has not passed. A tie stays before.
- **Pointer:**
  - A press on a title strip that travels 6 px is a drag; the rack captures the pointer.
  - The dragged module follows the pointer by a transform from wherever the rack has put
    it. The click after the release is swallowed.
  - A press on a control is the control's: turning a knob, checked in Chrome, never moved
    its module.
  - A drag over a row without room gives its reason once, not on every move.
- **Keyboard and screen readers:**
  - The move key is a button named "Move Filter". A press (Enter, Space, a click, or a
    screen reader's activation) lifts the module.
  - Arrows move it, a second press drops it, and Escape puts it back.
  - Focus moving out of the rack, or a press outside it, drops it where it is.
  - Arrows and Escape are kept from the page only while a module is lifted.
  - A module drawn afresh in another row keeps its key focused.
  - The live region says e.g. "Lifted Filter, row 1, position 2 of 3. Arrow keys move it,
    Enter drops it, Escape puts it back." A message said twice is still read twice: a
    no-break space comes and goes.
- **Sizing, a change from the plan:** CSS alone cannot give the faces a unit length. A
  `cqw` value in `--rack-unit` would be worked out again inside every face, and Pleat
  cannot register a typed custom property. So the mount measures the rack and writes
  `--rack-unit` in pixels on the rows: its width over `room`. A rack with no width yet
  keeps the 15px fallback.
- **The case:** each row is 3U, 133.35 mm, with the rails' aluminium lips showing above
  and below the panels. Free units get a blank matte panel, screwed in and hidden from
  screen readers. A lifted module stands above the others, with a deeper shadow and no
  spring or glow.
- **`Cables`, changed:**
  - A module carried by a transform moves its ports without resizing anything. So the
    rack sends a bubbling `rack-moved` event (`rackMoved`, from `cables.ts`) as it moves
    one, and `Cables` measures again.
  - The cables overlay now stacks above a lifted module. Chrome showed the ropes vanishing
    behind the module being carried, when on hardware they come with it.
  - Done in the story (§8): a held cable's plug shows at its port.
- **Mutations:** 29 tried; after three new tests (the tie, a full row, saying a refusal
  once), all are caught.
- **Chrome:** five modules in two rows of 42 units at 900px, with two cables over them,
  checked by keyboard and pointer.
  - One unit is 21.43px; rows are 563px and faces 542px.
  - Keyboard: Enter lifted, arrows moved, ArrowDown moved into row 2 with focus kept, and
    Escape put the module back.
  - Pointer: a click on the move key lifted the module, and a click away dropped it. A
    drag carried the filter into row 2, and its release did not lift it.
  - The cables' ends stayed on the carried module's ports, to a tenth of a pixel.
  - No errors.
  - `Moved` and `Said` arrive a moment after the key or click, through the runtime's
    queue: a script must wait for them, as a person does not notice.

## 8. The showcase story

- **The rack:** a "Rack" story with two rows of silent modules, made only of library parts.
  - The modules are Oscillator, Filter, Envelope, LFO, Sequencer and Mixer, each with plain
    names.
  - The knobs drive the curves, so turning the filter's cutoff moves its response curve.
- **Beside it:** the patch list.
- **Controls:** a few presets for the patch, and a switch for reduced motion so it can be
  seen without changing the system setting.
- **Docs:** a usage example and a docs row for each new part.

### Built

- **Where:** `/rack` in the showcase. The pure rules are in `apps/showcase/src/stage/voice.ts`
  and the component is `Voice`, in `stage/rack.ts`. The showcase's tests now run under the
  playground's Vitest config.
- **The modules:** Oscillator 8 units, Filter 16, Envelope 10, LFO 6, Sequencer 20 and Mixer
  10, in rows of 42.
  - The Filter has a response screen and the Envelope an envelope screen, both following
    their knobs.
  - The Filter's mode switch sits between Cutoff and Res. Below them, Chrome showed its jack
    legends running off the panel onto the rail.
  - The Filter is 16 units, not 12. The switch's printed positions are 7.5% of its width,
    so at 67 px across they were 5 px. At 16 units the switch is 119 px across and they
    are 8.9 px, as big as a subtitle. A screen is capped at a 12-unit panel's width, so the
    Filter still clears its screws by 39 px.
- **Patching:** presets "Basic voice" (5 cables), "Wobble" (4) and "Empty".
  - Cables come from a muted palette of nine, in turn.
  - A cable lifted out of an input keeps its colour, and does not count as a new cable.
  - The held end shows its plug in its port.
- **`Cables`, changed:** a `reducedMotion` prop holds the cables still when the page asks,
  whatever the system says. The story's switch uses it.
- **`effect-knobs` exports added:** `applyPatch`, `patchStep`, `PatchHold`, `PatchMove`,
  `PatchCable`, `PatchEvent`, `PortInfo`, `formatTime` and `formatFrequency`.
- **Tests:** ten for the rules and eight for the story.
  - Mutations: 7 tried. Three got through at first: cables not laid out again after a move,
    a held cable not drawn, and an unpatch taking every cable from an output. Three tests
    now catch them, and all seven are caught.
- **Chrome,** on the built site at 1400px:
  - every module clears its bottom screws, the Envelope by the least (13px);
  - keyboard patching LFO out to Mixer in 2 said both steps;
  - the Cutoff knob moved by arrows redrew the screen;
  - Wobble loaded, the Filter carried by its title strip took its cables with it, and the
    motion switch pressed.
  - The only console error is a 404 for a favicon, which the showcase has never had.

## 9. Browser tests

These run in the playground's Playwright suite, which already uses installed Chrome.

- **Keyboard:** pick Oscillator out, choose Filter in, and check the patch list shows the
  cable. Escape cancels a held cable, and Delete unpatches.
- **Mouse:** drag from an output to an input to join them; drag the plugged end away to
  unpatch.
- **Moving modules:** drag Filter by its title strip to the other row and check the order
  and that its cables follow; turn one of its knobs and check the module stays put; move it
  back with the keyboard; Escape during a keyboard move restores it.
- **Geometry:** after a resize or a move, every cable's ends are within 2 px of their
  ports' centres.
- **Rest:** once cables settle, no more animation frames are requested; under reduced
  motion, none are requested at all.
- **Performance:** with 24 cables, the rope step takes under 4 ms a frame. This is measured
  and reported, not used as a pass or fail gate.

Targeted mutation checks, temporary and restored afterwards:

- remove the rule that joins only output to input;
- stop the ends being pinned;
- drop the resize measuring;
- let a row overflow;
- let a press inside a panel lift the module.

Each should make a test fail.

### Built

- **Where, a change from the plan:** the story lives in the showcase, not the playground, so
  the tests drive the built showcase. They follow the promo site's suite:
  - `apps/showcase/playwright.config.ts` serves `dist` with vite preview on port 48763;
  - `apps/showcase/browser/rack.spec.ts` holds the tests;
  - the moon task is `showcase:browser`, which builds first, and it is in `check` in place
    of `showcase:build`.
- **Eight tests:**
  - keyboard patching, including the second output taking the cable "instead";
  - pointer patching, and a plug pulled out and let go over a blank panel;
  - carrying the LFO by its title strip into the top row, a knob turned by pointer without
    moving it, Escape putting a lifted module back, and the move key keeping focus;
  - a full row refusing the Sequencer, by key and by drag;
  - cables kept on their ports through two resizes;
  - cables swinging after a module move and then coming to rest;
  - cables hanging still under reduced motion, and under the story's own switch.
- **Geometry:** every cable's path ends within 2 px of its ports' centres, and the rope's own
  ends hang straight below them.
- **Rest, a change from the plan:** counting `requestAnimationFrame` calls measured the UI
  runtime's renders too: 12 of the 13 frames after a preset were not the cables'. So rest is
  judged by the drawing instead: two looks 400 ms apart see the same paths. A new cable is
  put in already hanging at rest, so swing is tested by moving a module.
- **A bug found, fixed in `Rack`:** focus fell to the page when Enter followed an arrow
  within a few milliseconds, as key repeat and some assistive tools send keys. The module
  was dropped before the caller drew it in its new row, and the redraw took its focused key
  away. The mount now remembers which module's key last took a key, and gives it the focus
  back if a redraw drops it to the page. It forgets on any pointer press, or when focus
  goes elsewhere. A happy-dom test reproduced it first.
- **Mutations:** the plan's five plus one for the focus fix, each failing at least one test.
  - Removing the resize measuring at first got through: the poll judged the cables before
    the new size was laid out. The test now waits for a port to move.
- **Steadiness:** 32 runs (the suite four times over) all passed, after two waits were added:
  - `open` waits for the page's fonts;
  - the still-cable tests wait for the new patch's cables to be drawn, not only listed.
- **Not done:** performance with 24 cables. The story has seven inputs, so it cannot hold 24
  cables, and the rope step is not timed in this suite.

## 10. Order of work

1. `rope.ts`, then `patch.ts`, then `arrange.ts`, test-first.
2. Done: what `Jack` and `Port` share moved into `sockets.ts`, `Jack`'s tests unchanged.
3. Done: `Port`, with scene tests for its names, keys and state.
4. **Spike, done 2026-12-08: yes.** A throwaway page ran a `Mount.make` cable overlay over
   four ports in installed Chrome, with the real `rope.ts`. It is deleted; its findings are
   kept here.
   - **Drawing:** it measured the ports on mount and drew two cables whose ends landed
     exactly on the port centres, 0.00 px off.
   - **Rest:** new cables cost two frames, then no more were requested.
   - **Re-rendering:** three re-renders of the view, which changed the ports' own text, left
     the mount's paths in place. The mount was not remounted, and the unchanged arguments
     did not re-trigger it.
   - **Moving a port:** a new `layout` number re-measured once. The cable swung over about
     45 frames, about 0.75 s, then stopped, its ends still exact.
   - **Repatching:** a new cable list through `changes` removed the dropped cable's path.
   - **Unmounting:** the overlay's removal ran the cleanup. The observer disconnected and
     no frames followed.
   - **Remounting:** it drew again, ends exact.
   - **Errors:** none. The page's only error was a 404 that never reached the page's own
     requests, most likely the missing favicon.
5. `Cables`, then `PatchList`.
6. `EnvelopeCurve` and `ResponseCurve`.
7. `SynthPanel`, then `Rack`.
8. The story, the browser tests, then screenshots at four sizes and in forced colours.

## 11. Later phases, for context only

- **Phase 2, one voice:**
  - an oscillator, filter and amp with an envelope and an LFO;
  - built on native Web Audio nodes, plus one worklet for the steep 24 dB filter;
  - it lives in a package of its own, named for mleko, with the library still free of sound;
  - the patch list from phase 1 becomes the audio graph.
- **Phase 3, the rest:**
  - a sequencer built on `StepRow` and the MIDI clock;
  - synthesised drum voices;
  - delay;
  - reverb from a generated impulse;
  - a mixer and a live scope.

## Risks and things not yet verified

1. **Mounts and rendering:** settled by the spike (section 10, step 4). A mount can find
   ports it did not render and own SVG paths the view never overwrites. Not yet tried:
   ports inside other components, such as `Port` nested in `SynthPanel` in `Rack`. They are in
   the same document, so `querySelectorAll` should still find them; the first `Cables`
   test checks it.
2. **Hidden ports:** ports that scroll out of view or sit inside a hidden module. Their
   cables need a rule; the proposal is to draw them to the rack's edge.
3. **Touch:** dragging a cable must not also scroll the page.
4. **Covering the rack:** cables over the panels can hide legends. Racks often let you dim
   cables (open question 4).
5. **Unknown costs:** the cost of 24 cables and the speed of the live region are guesses
   until measured.
6. **Moving while patched:** a module lifted mid-drag carries its ports with it, so its
   cables must follow the pointer, not only re-measure on drop. This needs the cached port
   positions to be offset by the drag each frame.

## Decided

- **Names (2026-12-08):** `Port` is a new part, not an extended `Jack`, because `Jack`'s
  press means "plug in or out", not "pick up a cable". The overlay is `Cables` and the
  module face is `SynthPanel` (agreed 2026-12-08), built on the library's existing
  `Panel` faceplate, which the deck and showcase use and which stays as it is.
- **Moving modules (2026-12-08):** in phase 1, through `Rack` and `arrange.ts`.
- **Response curve inputs (2026-12-08):** both, layered. `response` (required) is the main
  line, from `idealResponse` or the caller's own maths, so it follows the knobs at once and
  with no audio. `measured` (optional) is a faint trace behind it, for what the sound is
  really doing. Neither replaces the other, so the line never jumps when audio starts.
- **Cable colour (2026-12-08):** a cycled palette, as built. Each new cable takes the next
  of nine muted colours, and a lifted cable keeps its own. Signal type is already shown by
  each port's lamp, so colour stays free for telling cables apart.
- **Swing or sag (2026-12-08):** swing by default, as built. Rope physics runs when ports
  move, settles, then stops asking for frames. Under reduced motion, the system's or the
  page's, cables hang still.
- **Cable visibility (2026-12-08):** a three-way switch, built. `Cables` takes
  `visibility: "Shown" | "Dimmed" | "Hidden"` (`CableVisibility`, default Shown).
  - Dimmed sets a patched cable and its shadow to 30% opacity; Hidden hides them.
  - The cable in hand is always seen.
  - Patching works the same whichever is chosen, and the patch list still reads it.
  - The story's "Cables" key bank drives it.
  - Tests: a happy-dom test, two scene tests and a Chrome test. Three mutations were
    tried, and all are caught.
- **Home (2026-12-08):** the rack stays a showcase story through phase 2, while the sound
  package takes shape. It gets a page in Mleko once it plays.

## Open questions

None left from phase 1: all four were decided on 2026-12-08 (see Decided).
