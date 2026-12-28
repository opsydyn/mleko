# Mleko · Refrain · Echo

[Standalone player](dist/Echo.html) · [Compare the test recording](dist/Echo-Compare.html) · [Editable project](dist/Echo.zip) · [Score](Echo.mleko) · [Language reference](COMPILER.md#follow)

Open the standalone player offline in a WebGL 2 browser. It starts paused. The visuals can flash. Use **Reduce motion** to hold Stage still. This experiment is separate from the main app.

![A phrase before and after a combined edit](evidence/EchoComparison.png)

## Try it

1. In **Motion → Refrain → Follow**, pick a return. **Original** and **Return** show the same position in the phrase. Each line joins corresponding beats. Open **Evolution** to see which rules changed the scene and taps.
2. Drop a browser-decodable audio file onto Motion. The engine uses local PCM and ignores metadata for matching. Give the recording time to scan. Large files need enough memory for the decoded audio and the search can pause the interface.
3. Adjust tempo, key and arrangement limits, or change span, step and similarity under **Settings**. If you get too many similar passages, try a longer span or a higher threshold. **Source** takes you to the same rules in the editor. Use **Apply project** to update Stage. **Save project** exports the score and three imports for **Open score**.
4. Close the editor. In **Pearls → Takes**, press **Record** and tap pads or keys 1–9 during playback. Stop recording. Keep **As played** for a take recorded in a source phrase or link the first tap to a chosen source. Check **Recall** and play through a return. Save takes separately. The source take and manual replay stay unchanged. Current pad contents determine what you hear.

The built-in track is the original Night Current. The comparison uses temporary edits of that recording in a controlled test. The test supplies only decoded audio to the detector. The proof page includes its measurements and screenshots.

## Verify

Use Blood 0.0.19, Node 24, FFmpeg with rubberband, Chromium and Python Playwright. The optional checks below run with muted playback or in memory.

```sh
./build.sh
mkdir -p evidence
node tools/check-chroma.mjs > evidence/echo-chroma.json
node tools/check-echo.mjs > evidence/echo-audio.json
python3 -B tests/echo-gestures.py > evidence/echo-gestures.json
python3 -B tests/follow-editor.py > evidence/echo-editor.json
node tools/echo-report.mjs
```

[Build log](evidence/echo-build.log) · [Pitch sweep](evidence/echo-chroma.json) · [Audio trials](evidence/echo-audio.json) · [Browser sampler](evidence/echo-gestures.json) · [Editor](evidence/echo-editor.json)

The remaining chapters and earlier evidence describe previous prototypes.

---

# Mleko · Refrain · Variations

[Open Variations](dist/Variations.html) · [Watch the silent comparison](dist/Variations.mp4) · [Compare four poses](dist/Variations-Compare.html) · [Visual guide](dist/Variations-Guide.html) · [Editable project](dist/Variations.zip) · [Score](Variations.mleko) · [Language reference](COMPILER.md#variations)

Open the standalone HTML in a WebGL 2 browser. It works offline and starts paused. The visuals can flash. **Reduce motion** holds the Stage still. The prototype is separate from the main app.

![The original six-beat phrase and its three variations at the same relative beat](evidence/VariationsComparison.png)

## See and edit the variations

1. Open **Motion**. In the Refrain inspector choose **2 · Visit 1**, **2 · Visit 2** or **2 · Visit 3**. The first number identifies the original phrase. **Original** and **Return** jump to matching midpoints. **Lead-in** lets you play through the transition.
2. On the included recording, the second original begins at beat 32 (14.57 s). The six-beat phrase returns at beats 40, 48 and 56. Inspect **Evolution** to see how changes in the sound affect the three forms and the taps.
3. Choose **Shift** and change the coefficient for `visits` from 1 to 2. Compare the pad shifts across visits. Open **Source** to see the typed `2pad` term. Try editing a term there and return to **Scene**. Use **Disable** under Evolution to restore the original recall behaviour.
4. **Apply project** updates the running instrument. **Save project** exports the entry and its three imports. Reopen the ZIP with **Open score**.
5. Drop a recording on Motion or Stage. The browser must support the format and have enough memory to decode it. Matching scans the sound locally. Try adjusting span, step or threshold in **Settings**. Similar rhythms can produce false matches. When no phrase matches, the authored score continues normally.

Blood/WASM counts each original's returns in recording order. It compares each whole return to its original for changes in energy, bass share and brightness, and measures how closely their contours match. The score combines these measurements with the visit number. The resulting controls are fixed for that visit while the animation continues. Looping and seeking revisit the same variation. Live inputs and the Stage feedback layer keep their own history.

## Hear your own gestures return

Close the editor to reach Stage. Choose **Pearls**, open **Takes** and start playback. Press **Record**, tap the pads or use keys 1–9, then stop recording. Keep **As played** for taps played during an original phrase, or select the source at **beat 32** to anchor your first tap to it. Check **Recall** and play from just before 18.15 s. Each return plays the current samples on the transformed pads with the timing and pressure specified in the score.

Manual replay and saved takes retain the original taps. Recalled events never feed back into the take. After opening a take or changing the recording, choose a source phrase to link it again. The project ZIP contains the rules. Save your take separately in **Takes**.

## Verify this build

Use Blood 0.0.19 and Node 24. The audio and browser checks also use FFmpeg, Chromium, Python Playwright and Pillow.

```sh
./build.sh
mkdir -p evidence
node tools/check-evolve.mjs >evidence/evolve.json
node tools/check-variations.mjs >evidence/variation-audio.json
python3 -B tests/variations.py
VARIATION_SCREENSHOT=evidence/VariationsTakes.png python3 -B tests/variation-gestures.py >evidence/variation-gestures.json
node tools/variations-report.mjs
python3 -B tests/variations-guide.py >evidence/variations-guide.json
python3 -B tools/variations-clip.py >evidence/variations-clip.json
```

[Build log](evidence/build.log) · [Native checks](evidence/evolve.json) · [Audio measurements](evidence/variation-audio.json) · [Tap scheduling](evidence/variation-gestures.json) · [Editor and pixel comparisons](evidence/variations.json) · [Guide checks](evidence/variations-guide.json) · [Clip checks](evidence/variations-clip.json)

Browser checks used muted, offline Chromium with WebGL 2 through SwiftShader. They measured scheduled Web Audio events and Motion pixels. The silent video uses offline frame capture. These checks do not measure physical GPU performance or assess the sound by ear. The chapters below and other archived reports cover earlier experiments.

---

# Mleko · Refrain

[Open Refrain](dist/Refrain.html) · [Watch both returns](dist/Refrain.mp4) · [Explore the controls](dist/Refrain-Guide.html) · [Editable project](dist/Refrain.zip) · [Score](Refrain.mleko) · [Language reference](COMPILER.md#refrain)

This standalone experiment is separate from the main app. Open the HTML in a WebGL 2 browser. It works offline and starts paused. The visuals can flash. **Reduce motion** holds the Stage still.

![Refrain and two paired phrases in Motion](evidence/RefrainStudio.png)

## Try a return

1. Open **Motion**. On a wide desktop it opens automatically. Choose a pair in **Refrain** and switch between **Original** and **Return** to see the same point in both phrases. Choose **Lead-in** and play to watch the dissolve. Check **Audio** for transport sync.
2. On the included recording, the first pair starts at 0.23 s and 7.40 s. At 9.19 s, set **Visual mix** to zero to see the new choreography, then raise it to see the earlier pose take over. The second pair starts at 14.57 s and 21.74 s.
3. Drop a recording on Motion or Stage. The browser has to be able to decode it and hold it in memory. Matching uses the decoded sound locally and never reads genre tags. Try a shorter span or a smaller step if a return is missed. Lowering the threshold accepts looser similarities and can introduce false positives. A recording with no convincing returns just follows its own score.
4. Choose **Source** to edit the same settings in Code. Return to **Scene** to inspect the draft. **Apply project** changes the running instrument. **Save project** exports the entry and its three imported scores. Reopen the ZIP with **Open score**.

## Play a gesture back on a later phrase

Close the studio to reach Stage. Choose **Pearls**, open **Takes** and check **Recall**. During an original phrase, press **Record** and play keys 1–9 or tap the pads. Stop recording or leave it running through the return. The taps come back at their original beat offsets with the gain specified in the score. They are never added back into the take. **Recall** can be turned off during performance. No taps are captured until you choose Record.

A saved take contains beat offsets, pad numbers and pressure. It has no audio, filename, absolute time or phrase identity. Use **Open** in Takes and pick a source from **Link a phrase** to align the first tap to that source. This also lets you attach a take to a different recording. Changing the recording clears the association. With **Dots**, each gesture plays whichever cut the live bank currently holds. With **Pearls**, the bank represents selected passages from the recording.

```mleko
refrain(song, span: 8beat, step: 4beat, threshold: 0.70) {
  visuals(mix: 1, fade: 1beat)
  gestures(mode: recorded, gain: 0.8)
}
```

The example scans eight-beat windows starting every four beats. A match recalls all three 3D voices, including morphs, swarms, placement, abstraction and style cues. The new phrase fades into and out of the recalled pose over one beat at each edge. Stage audio, live inputs and Milk feedback continue moving forward. The search compares rhythmic and spectral contours. It can miss variations or confuse passages that have similar dynamics. See [the compiler reference](COMPILER.md#refrain) for limits and controls.

## Reproduce the checks

Use Blood 0.0.19, Node 24, FFmpeg and Chromium with Python Playwright and Pillow. Run `./build.sh` to compile the native tests, build the WebAssembly module, pack the players and run the JavaScript and parity suites. The following focused checks exercise the actual standalone HTML. The clip is silent and uses offline frame capture. It measures no real-time rendering speed.

```sh
mkdir -p evidence
node tools/check-repeats.mjs >evidence/repeats-audio.json
python3 -B tests/refrain.py
RECALL_SCREENSHOT=evidence/RefrainGestures.png python3 -B tests/refrain-gestures.py >evidence/refrain-gestures.json
node tools/refrain-report.mjs
python3 -B tests/refrain-guide.py >evidence/refrain-guide.json
python3 -B tools/refrain-clip.py
```

[Build log](evidence/build.log) · [Recording and control](evidence/repeats-audio.json) · [WebGL comparisons and editing](evidence/refrain.json) · [Gesture scheduling](evidence/refrain-gestures.json) · [Guide checks](evidence/refrain-guide.json)

The browser checks used muted Chromium and WebGL 2 through SwiftShader. The pixel comparisons sample the Motion preview. Live Stage feedback depends on playback history. Web Audio checks observe scheduled starts and sample offsets. The remaining chapters document earlier experiments retained in this kit.

---

# Mleko · Dynamics, Ensemble and Takes

[Play Ensemble](dist/Ensemble.html) · [Watch the turn](dist/Ensemble.mp4) · [See the controls](dist/Ensemble-Guide.html) · [Open Dynamics on its own](dist/Dynamics.html) · [Read the language reference](COMPILER.md#continuous-dynamics)

The standalone player runs locally in a WebGL 2 browser. It opens paused and includes a demo recording. The stage can flash. Use **Reduce motion** for a still picture. Local files stay in the browser. The main Mleko app and the original Momentum prototype remain separate.

![Three independent shapes on the same clock](evidence/EnsembleStudio.png)

## First rehearsal

1. Open **Ensemble.html**. On a smaller screen choose **Motion**. On **Lead**, choose key 3, scroll the inspector to **Lead-in** and press **Play**. Turn on **Audio** to follow the recording. The iris redirects the morph at beat 16 and arrives at rest on beat 24. The silent video reaches this redirect three seconds in.
2. **Dynamics** controls how each morph responds. Drag **Spring** down, then change **Damping**. Play the same turn again. Choose the code icon beside Dynamics to edit its statement directly. **Scene** returns to the corresponding track. The [solo score](Dynamics.mleko) isolates this lead.
3. Choose **Luna** or **Sol** above the inspector. Each voice has its own keys and blend graph. **Place** edits its home, size and coupling. Try −0.8 on Luna to reverse its pull. Choose **Keys** to return. The plus button adds a fourth voice. Selecting a different voice keeps the same playhead and camera.
4. Use **Apply project** to hear and see the draft on Stage, then **Save project** to keep the entry and three imports. Reopen the ZIP with **Open score**. [Ensemble project](dist/Ensemble.zip) · [Ensemble source](Ensemble.mleko) · [Solo project](dist/Dynamics.zip)

## Record a portable take

![Portable take with three editable gestures](evidence/TakesStage.png)

Close Scene to return to Stage. Choose **Pearls**, open **Takes** and press **Record**. Play the numbered pads or keys 1–9, then press **Stop** in the take strip. The first tap becomes beat zero. A pressure-sensitive pen can set a different level on each tap. Select a dot to edit its beat, key and level. Remove and Undo work on this performance independently of the score.

**Save** in Takes writes a separate `.take.json` containing beat offsets, pad numbers and pressure. Choose **Open audio** and load a local file the browser can decode. Let the new pearls appear. **Replay** uses the new tempo map and the samples on the current bank. **Open** in Takes imports a gesture file from a previous session. The performance lasts up to 256 beats or 256 taps. Save it before closing the page.

## Build and verification

Run `./build.sh` with Blood 0.0.19 and Node 24. The full source kit includes the Blood engine, browser host, typed scores, packaged players, tests and captures. The [clean build log](evidence/build.log) records the unit suites and parity checks. The [native measurements](evidence/dynamics-reference.json) cover 5,040 turns, 91,840 poses and up to eight actors. The velocity and acceleration checks concern the authored morph. Other inputs and deliberate cuts remain independent.

To repeat just these browser checks with Chromium, Playwright and Pillow installed, run the following in this directory.

```sh
python3 -B tests/dynamics.py
python3 -B tests/momentum-vertices.py Dynamics
python3 -B tests/ensemble.py
python3 -B tests/takes.py Ensemble >evidence/takes.json
node tools/ensemble-report.mjs
python3 -B tests/ensemble-guide.py
```

[Live clock checks](evidence/dynamics.json) · [WebGL vertices](evidence/dynamics-vertices.json) · [Ensemble edits and ZIP round trip](evidence/ensemble.json) · [Web Audio scheduling](evidence/takes.json) · [Gallery checks](evidence/ensemble-guide.json)

The browser checks used offline, muted Chromium with SwiftShader. The take check loaded a shorter excerpt of the bundled recording, verified destination sample offsets and measured scheduling on the Web Audio clock. The Node suite also tests different tempo maps. Physical audio latency and sustained hardware frame rate remain unmeasured.

Run `python3 -B tools/ensemble-clip.py` with FFmpeg to recreate the silent movie. It steps the actual preview at [24 samples per second](evidence/ensemble-clip.json) for 7.5 seconds. The performance of a live display cannot be inferred from this movie.

The chapters below describe earlier prototypes. Their screenshot guides and browser evidence are preserved from their respective builds.

# Continuum · Momentum

[Open the standalone player](dist/Momentum.html) · [Watch the comparison](dist/Momentum.mp4) · [Browse the screenshots](dist/Momentum-Guide.html) · [Editable project](dist/Momentum.zip) · [Read Momentum.mleko](Momentum.mleko) · [Momentum reference](COMPILER.md#carrying-momentum)

Open **Momentum.html** locally in a WebGL 2 browser. It includes the Blood/WASM engine, score, imports and demo recording. It starts silently. The stage can flash. **Reduce motion** holds it still.

![The three-entity blend turning into iris halfway through the second morph](evidence/MomentumMorph.png)

## Follow the turn

1. On a wide desktop, the player opens in **Motion**. Choose key 3, the morph to `iris`. Press **Lead-in** and then **Play** to watch from two beats before the turn. Use **Go to start** to land on the exact instant.
2. Select **Carry velocity** or **Reset velocity** under **Momentum** and replay the lead-in. Follow the cyan line in **Blend**. With carry, the lotus keeps growing briefly before giving way to the iris. The arrows show which shares are rising or falling. The %/s readout measures how many percentage points of the blend change hands each second.
3. Choose **Source** to jump to the key in Code. Edit the duration or momentum, then return to **Scene**. Use **Apply project** and **Save project** to keep the draft with its imports. The ZIP reopens with **Open score**.
4. Choose key 9 to follow the four-way blend after the last drop. A local recording with no detected drop leaves those keys inactive.

```mleko
motion(ring) {
  at 0beat show(halo)
  at 1bar morph(bloom, over: 5bar, twist: 0.62)
  at 1phrase morph(iris, over: 2bar, twist: -0.78, momentum: carry)
}
```

Set `momentum: carry` on the **incoming** morph. On the demo grid at beat 16, halo and bloom hold 35.2% and 64.8% of the shape. Bloom is still gaining 16.068 percentage points per second. Blood carries the current pose and signed rates through the turn and brings the blend to rest at 100% iris on beat 24. Seeking reconstructs the same motion directly from the score.

New morphs created in the editor default to carry. Existing scores that omit the option retain the original reset behaviour. Carry keeps the morph velocity continuous. Acceleration can change, and independent audio, rig expressions and intentional cuts can still change the picture.

## Verify Momentum

Run `./build.sh` with Blood 0.0.19 and Node 24. The [build log](evidence/build.log) includes the native tests, Node suite, parity checks and [numerical checks](evidence/momentum-reference.json) across 10,080 redirects. [The evaluator](engine/motion.blood) runs in WASM. [The independent checker](tools/check-momentum.cjs) samples the compiled trajectories on both sides of each turn.

With Playwright, Chromium and Pillow installed, run the following from the kit directory.

```sh
python3 -B tests/momentum.py
python3 -B tests/momentum-vertices.py
node tools/momentum-report.mjs
python3 -B tests/momentum-guide.py
```

The [editor checks](evidence/momentum.json) cover editing in both directions, seeking and reopening the export. The [WebGL measurements](evidence/momentum-vertices.json) compare particle and trail velocities at three turns using offline Chromium with SwiftShader. With the rigs held still at beat 16, the measured particle speed immediately after the turn was 99.996% of the incoming RMS speed for carry and 0.035% for reset.

Run `python3 -B tools/momentum-clip.py` with FFmpeg to recreate the silent 7.5-second comparison. The turn is three seconds in. The clip steps the actual preview at [30 samples per second](evidence/momentum-clip.json). Live frame rate and physical GPU performance are unmeasured.

Earlier instruments and their original guides and evidence follow for reference.

# Orbit · Continuum

[Open the instrument](dist/Continuum.html) · [Watch the redirect](dist/Continuum.mp4) · [See the screenshots](dist/Continuum-Guide.html) · [Read Continuum.mleko](Continuum.mleko) · [Download the project](dist/Continuum.zip) · [Check the maths](COMPILER.md#redirecting-a-moving-shape)

Open **Continuum.html** locally in a WebGL 2 browser. The standalone player includes the Blood/WASM module and demo recording. It starts silently. The stage can flash. **Reduce motion** holds it still.

![Three moving surfaces at beat 20 in the Motion editor](evidence/ContinuumMorph.png)

## Try a redirect

1. On a wide desktop the player opens in **Motion**, paused halfway to `iris`. On smaller screens open **Motion** and choose key 3. **Entities** shows the current share of each moving surface.
2. Select **Go to start**. At beat 16, `halo` and `bloom` still have 35.2% and 64.8% of the blend. Press Play to see both flow into `iris` over two bars. Enable **Audio** to follow the recording. The same key follows the musical grid when you drop in a local track.
3. Drag the second morph earlier or stretch the first one. Overlapping blocks are on separate rows. **Source** selects the corresponding statement. Edit the destination or duration in Code and return to **Scene**. **Apply project** commits the draft. **Save project** exports the score and its three imports. Reopen the ZIP with **Open score**.
4. Choose key 9 to see a second turn mid-morph. After the last drop, `iris` starts moving into `bloom`, turns toward `shards`, then resolves into `halo`. All four rigs are live at the midpoint. With a recording that has no detected drop, those keys stay inactive.

The score uses the same typed motion syntax as Orbit. Overlap controls the change of direction. Up to eight actors can contribute. In this original score each redirect preserves the pose and starts a fresh easing curve. Use `show` for an intentional hard cut.

## Verify Continuum

Run `./build.sh` with Blood 0.0.19 and Node 24. Run `python3 -B tests/continuum.py` with Playwright, Pillow and Chromium, followed by `node tools/continuum-report.mjs` to rebuild the screenshot guide. The browser check uses offline, muted Chromium with SwiftShader. It compares the same canvas at the same clock instant with the new key present and postponed, checks each contributor independently and reopens the project's own export. The guide and screenshots show the supplied demo recording.

To reproduce the silent ten-second clip, run `python3 -B tools/continuum-clip.py` with FFmpeg available. It seeks the actual WebGL preview at 30 samples per second and adds a readout of [the native weights for each frame](evidence/continuum-clip.json). The redirect happens six seconds into the clip. This offline render measures the poses at precise times. It does not measure live playback speed.

[Native code](engine/motion.blood) · [WebGL shader](src/choreography/flow.vert) · [Browser results](evidence/continuum.json) · [Numerical verification](evidence/motion-reference.json) · [Integration tests](tests/continuum.test.mjs)

# Prism · Orbit

[Open Orbit](dist/Orbit.html) · [Compare the screenshots](dist/Orbit-Guide.html) · [Read the score](Orbit.mleko) · [Get the editable project](dist/Orbit.zip) · [Read the motion specification](COMPILER.md#adaptive-3d-motion)

Orbit is a standalone Phase 2 player and editor. Open **Orbit.html** locally in a WebGL 2 browser. No server, account or connection is needed. The stage can flash and move quickly. **Reduce motion** holds the stage still. Preview playback is opt-in.

![Scene studio showing Orbit's first phrase morph and independent abstraction lane](evidence/OrbitMorph.png)

## Try the drop

1. **Start in Motion.** On a wide screen the editor opens paused halfway through the first phrase morph. Otherwise select **Motion**. Click the pink block on **Shape** to see a 144-prism swarm. Select **Go to start** to land on its exact onset. Scrub or play to see the pieces gather into the double iris. Switch on **Audio** to play the recording with the draft.
2. **Change the recording.** Drop a browser-supported audio file in Motion or click the recording name. The local scan estimates the pulse, changes in tempo, buildups, drops and breakdowns. Genre metadata remains opt-in. The **Inactive** button finds keys with missing sections, collisions or out-of-range times. Orbit's bundled excerpt has no detected breakdown.
3. **Set the clock.** Select **Beat grid** for beats per bar, bars per phrase, pulse origin and optional BPM lock. The estimated pulse may be an offbeat. Seek to a known downbeat and use **Set here**. These controls also update the grid in **Blends**. Meter and phrase length are authored groupings.
4. **Edit two lanes.** Drag a block to retime it. Its anchor and unit stay intact. Pull the right edge to resize it. Drag an actor from **Entities** onto a shape block to change the target. Use **+ Key** to add an action. Abstraction is independent, so an entity can fade into particles while changing shape. The last active key holds its result. An explosion remains in flight until another shape key brings it back.
5. **See the code.** Choose **Source** to select the statement. Change the count, twist, anchor or duration. With the caret in the edited key, select **Scene**. The inspector follows the source. Invalid text leaves the live performance intact. Undo and redo operate on the draft. **Apply project** commits it. Close the editor to see the complete stage with its Milk shader, Taffeta and pearls.
6. **Save and reopen.** **Save project** downloads Orbit, Ice, Spectrum and Taffeta as editable score files. Open the ZIP with **Open score**. Recordings are not embedded in that project. Reattach one to rebuild the clock.

The preview and Stage use the same Blood pose. The preview has its own camera and isolates the 3D geometry. The Stage adds Milk feedback, linked audio layers and manual controls. This build also supports overlapping morphs in existing Orbit scores. See [Continuum](Continuum.mleko) for an example.

[Full stage at the drop](evidence/OrbitStage.png) · [Mobile inspector](evidence/OrbitPhone.png) · [Native code](engine/motion.blood) · [Build log](evidence/build.log) · [Numerical verification](evidence/motion-reference.json) · [Browser checks](evidence/motion.json) · [Standalone scene test](evidence/motion-starter.json)

## Build and test

This build uses Blood 0.0.19 and Node 24. Run `./build.sh` to compile the WASM module and standalone players, run the tests and compare numerical results with independent calculations. Run `./verify-ui.sh` for the offline UI suites using Python Playwright, Chromium and FFmpeg for the shortened recording. The focused checks are [motion.py](tests/motion.py), [motion-starter.py](tests/motion-starter.py) and [motion-guide.py](tests/motion-guide.py). Generate the gallery with `node tools/motion-report.mjs` after saving the first test's JSON output to `evidence/motion.json`.

The following chapters describe the earlier instruments included in this separate build.

# Prism · Relay

[Launch Relay](dist/Relay.html) · [Compare key moments](dist/Relay-Guide.html) · [Read Relay.mleko](Relay.mleko) · [Download the editable project](dist/Relay.zip) · [Read the language reference](COMPILER.md#adaptive-anchors)

Open **Relay.html** in a WebGL 2 browser. The player runs offline, separately from the main app. At desktop widths of 1200 px and up it opens the timeline paused one phrase into the demo. On smaller screens select **Timeline**. Press play or drop a local recording on Stage. The visuals can flash. **Reduce motion** holds the composite still.

![Relay at the four-beat lead before the first drop](evidence/RelayLead.png)

## Try a musical transition

1. **Find the drop.** Select the key four beats before the first drop. In the demo it lands at 12.528 s. The mix holds until 14.320 s, when Relay switches to 80% Metal and 20% Techno. The [comparison](dist/Relay-Guide.html) shows how the same score follows a shorter intro.
2. **Change the lead.** Set **Offset** to −8 or drag the key left. It remains attached to that drop. **Source** jumps to the corresponding `before drop(1) by 8beat` line. Change the offset in the text, place the caret on that line and choose **Blends** to see it move back. Comments and other statements stay intact.
3. **Build a phrase.** Choose **Snap**, then double-click the chart or use **Add key**. Use **Anchor** to select seconds, beats, bars, phrases or a specific buildup, drop or breakdown. Dragging respects the grid. Hold Alt to move freely. A missing section leaves its key inactive and editable. Use **Inactive** to find it.
4. **Align the grid.** Open **Beat grid**. The scan estimates pulse, tempo changes and sections from sound. Use **Set here** at a known downbeat if the pulse is off, or lock the BPM. You choose the meter and phrase size. Relay uses four beats per bar and four bars per phrase. `at 1phrase` lands 16 beats after beat zero. The meter and phrase length apply to all style keys in this score. The Stage readout counts bars from 1, so that first phrase boundary reads **BAR 005**. It follows the active score until you preview the draft.
5. **Preview and keep it.** **Preview on stage** auditions the draft. **Apply project** commits it. Invalid edits leave the running performance intact. **Save project** downloads Relay and its three imported scores. Reopen with **Open score** and reattach the recording. The same source resolves against each new track. Genre metadata stays opt-in.

## Build and verification

Run `./build.sh` with the Blood compiler and Node available. It builds the standalone players and runs the native and JavaScript tests. Run `./verify-ui.sh` for the offline UI suites with Python Playwright, Chromium and FFmpeg for the excerpt checks. The editable project ZIP and screenshot guides are produced during UI verification.

[Build log](evidence/build.log) · [Clock accuracy](evidence/clock-reference.json) · [Timeline round trips](evidence/adaptive.json) · [Ten intro trims](evidence/adaptive-excerpts.json) · [Timing engine](engine/grid.blood) · [Visual editor](src/anchor-editor.mjs)

The following Cascade walkthrough demonstrates the existing seconds-based workflow, which also runs in this build.

# Prism · Blend studio

Open [Cascade.html](dist/Cascade.html) in a desktop browser with WebGL 2 and select **Timeline**. The player runs offline with the bundled Night Current excerpt or a recording dropped onto Stage. Cascade is an example of a Prism score with a five-key arc and three reactions. Switch to **Prism** for a blank timeline that follows the sound. This build is separate from the main app. The stage can flash and move quickly. **Reduce motion** holds the composite still.

[Compare screenshots](dist/Blend-Guide.html) · [Open the project ZIP](dist/Cascade.zip) · [Read Cascade.mleko](Cascade.mleko) · [Style language](COMPILER.md#style-choreography) · [See the drop](evidence/BlendDrop.png) · [Mobile editor](evidence/BlendMobile.png)

![A selected key at six seconds in Cascade, alongside the live Stage](evidence/BlendTimeline.png)

## Make a visual phrase

1. **Start with a key.** Select the diamond at six seconds. The chart shows the resulting mix after section reactions and mixer settings. The faders below it show the selected key's relative weights. Increase Techno and reduce Trance to shift the material from bloom to grid. Influence controls how much of that key replaces the mix from the recording.
2. **Place the transition.** Drag a diamond, use its left and right arrow keys in tenths of a second, or type the exact time. Shift increases the step to one second. A key can cross its neighbours. Choose Smooth, Linear or Hold to control its path to the next key. Double-click empty space on the chart, or seek and press **Add key**. Use **+** and **−** to zoom around the playhead and the horizontal slider to pan.
3. **React to the track.** Click a labelled section to seek there, or use the Buildup, Drop and Breakdown buttons. A plus sign adds a rule. The number beside an existing rule counts the matching sections. Try changing Drop to 0 Metal and 100 Techno. With attack at zero it hits immediately. Increase release to let the underlying keys gradually return. A rule with zero detections stays ready for the next track.
4. **Rehearse.** The chart always shows the checked draft. **Preview on stage** temporarily sends its style weights through the applied score's existing bindings. **End preview**, switching views or closing the panel restores the applied weights. Small screens switch between the editor and stage when previewing. Use the style mixer for a manual override. A locked style bypasses the timeline. Exclusions remain active. Genre tags start off per recording.
5. **Edit both ways.** **Source** selects that very statement in the [highlighted editor](evidence/BlendSource.png). Edit it, place the caret on a mix and choose **Blends**. The same row is selected visually. Every edit goes through the project compiler. An error keeps the previous performance live. Undo or redo a visual gesture, reset the draft, or use **Apply project** to commit all changes. The project footer can undo an apply.
6. **Keep the work.** **Save project** downloads the checked entry and three imports. Reopen this ZIP with **Open score**. The ZIP contains the DSL only. Reattach the recording to regenerate the section map. Keys keep their time in seconds, and reactions move with the audio. The project does not store metadata permission or session mixer settings.

The timeline supports 64 timed keys and one rule for each section type. It becomes available for imported scores using a Track genre signal. The detector is heuristic. The demo has two buildups and one drop. A [separate detector test](tests/stage/structure.test.mjs) follows all three section types from analysis to the WASM blend evaluator. The editor uses [one draft](src/blend-editor.mjs), [source spans](src/blend-source.mjs) and the [Blood parser and evaluator](engine/blends.blood).

## Checks for this build

[Browser results](evidence/blends.json) · [Same-frame comparison](evidence/blend-pixels.json) · [30,000 WASM samples](evidence/weights.json) · [Independent calculation](tools/check-blends.cjs) · [Integration tests](tests/blends.test.mjs) · [Source round trips](tests/blend-source.test.mjs) · [Build log](evidence/build.log)

The offline browser check uses a muted Chromium instance with software WebGL. At 14.32 seconds, changing the drop's Metal weight from 72 to 0 shifted the live mix from 67% Metal to 97% Techno. The pixel test compares the central 390 × 280 stage region in the two captures. It checks visual and typed edits, playback, preview isolation, invalid code, dragging a key across a neighbour, application undo, ZIP export and reopening, and 10 viewport widths. The older Prism and Moiré galleries below document the underlying tools. Physical GPU performance remains unmeasured.

# Prism · Original audio controls

Open [dist/Prism.html](dist/Prism.html) locally in a modern browser with WebGL 2. Drop a recording on Stage or choose **Open audio**. **Follow audio** starts on, **Use genre tag** starts off. The included Night Current excerpt works immediately without a file. The Stage can flash and move quickly. **Reduce motion** holds the composite still and suppresses the moving controls.

[Compare moments](dist/Prism-Guide.html) · [Prism project](dist/Prism.zip) · [Alloy project](dist/Alloy.zip) · [Prism source](Prism.mleko) · [Shader and entities](Spectrum.mleko) · [Track signals](COMPILER.md#track-genre)

## Listen, then choose

The colour strip above Stage shows the mix over the whole track. Drag the white playhead or focus the strip and use the arrow keys to seek. The live percentages show how much of each visual material you see. They are artistic weights, not a measure of how likely the track is to belong to a particular genre.

| Sound | How Prism responds |
| --- | --- |
| A steady pulse, sustained mids and stereo spread | Trance opens a luminous flower and a cyan spiral. |
| A compact, bass-led pulse | Techno steps through a green grid. |
| Bright attacks with dense, sustained mids | Metal fractures the picture and scatters prisms. |
| Short clips, silence, weak evidence | Neutral brings out the silk and amber ripples. |

The local Blood/WASM analyser reuses the same decoded samples and short-window power measurements as pearl discovery. It scores overlapping windows of up to six seconds every second, then smoothly interpolates at the playhead. The browser scans a dropped file before the mix is ready. This is a deterministic heuristic. It has no trained model or measured classification accuracy. Hybrids, live drums and compression may yield surprising balances. All nine pearls remain playable.

## Make a trance track look different

* Click **Techno**, **Metal** or **Neutral** to hold that material. The music still drives the motion. Click **Follow audio** to let the sound blend styles again.
* In **Style mixer**, uncheck **Trance** to remove it from both the automatic and manual mixes. Active styles share its weight. Clicking a style directly restores that style and locks it.
* Set Techno to 70, Metal to 30 and both other faders to zero for a 70/30 palette. At 0% **Audio influence** the palette is fixed. At 55% the performance combines 45% of that palette with 55% of the changing acoustic mix. At 100% the sound takes over. Moving a fader when fully automatic starts at 50% influence. Relative amounts are normalized and an empty palette falls back to Neutral.
* Mixer choices stay in the current page across track changes. **Reset mixer** restores the starting mix, clears exclusions and turns tag access off. Mixer settings and tag consent are session controls. To keep a mapping in the project, write its signal expressions into the score.
* Choose **Open score** and load [Alloy.zip](dist/Alloy.zip) for an example that only uses sound. Its [score](Alloy.mleko) crossfades a grid and fractures from bass and pulse directly. It has no genre inputs, so the genre controls stay hidden.

## Optional metadata

**Use genre tag** applies only to the current local recording. Prism skips genre extraction by default. Audio decoding still reads the file and technical headers. Opting in lets the first recognized genre contribute up to 15% of the audio-driven portion, scaled down if the sound disagrees. Manual locks, exclusions and silence take priority. Unchecking the box clears the hint and invalidates outstanding reads. Switching between Stage and Weave on the same recording preserves permission. Every new recording starts with it off. Nothing is uploaded or inferred from file names.

The local reader supports ID3v1 and v2.2–2.4, WAV INFO and embedded ID3, FLAC comments, Ogg Vorbis and Opus comments, and common MP4/M4A genre atoms. Audio decoding depends on browser codec support and available memory.

## Edit the mapping

1. Open **Patch** in Prism. **Genre** shows the mix. **Audio** shows measurements that remain independent of your visual choices. Select **bass** on Audio, then **ripple** on Surface.
2. Choose **Code** to see the edit. Try `bind ring.ripple <- song.audio.pulse * pearls.transient`. Return to Canvas to see both cables. **Apply project** commits a checked draft. **Save project** exports all four reachable scores without the recording.
3. In an unmodified Moiré patch, choose **＋ Signal → Use genre… → Trance → Create**. Connect **isTrance** to a destination and apply. A declared Track can also expose audio measurements through Code.
4. Edit [Spectrum.mleko](Spectrum.mleko) for the palette and geometry. In Prism, `q10` through `q13` select the materials and `q14` and `q15` carry the stereo swell and attack. Scene rehearsal uses its own clock. Use Stage to see live modulation.

## Verification

The [player run](evidence/genre.json) includes a moving transport, repeat seeks, the mixer, manual locks, the patch canvas, project export and reopening, and two copies of the same MP3 frames with conflicting tags. [The format check](evidence/genre-formats.json) uses temporary versions of the project's own excerpt and verifies opt-in across six formats. [The pixel check](evidence/genre-pixels.json) compares four manual choices on a paused frame, excluding the transport. [The backend check](evidence/genre-render.json) measures average RGB in that area through Graph, GPU and WASM. Chromium used software WebGL. These checks do not establish frame-rate performance or physical GPU parity. The managed browser loaded the packed HTML into an offline page.

[Native classifier](engine/style.blood) · [Window tests](tests/weave/style.test.mjs) · [Consent and mix tests](tests/genre.test.mjs) · [Graph tests](tests/genre-patch.test.mjs) · [Metadata fixtures](tests/genre-tags.test.mjs)

The sections below describe the included Moiré tools and their original gallery. The separate Prism comparison above covers the new controls.


## Scene studio

Open [dist/Mleko.html](dist/Mleko.html) in a browser with WebGL 2. In **Moiré**, choose **Patch → Scene**. Press play under the 3D viewport to rehearse. The preview has its own beat clock and starts paused. If the track is already playing on Stage, it keeps playing while you edit.

[Open the screenshot gallery](dist/Verification.html) · [Play Moiré Aurora](dist/Moire-Aurora.zip) · [Try a local agent run](examples/Agent-run.json)

## Play Aurora

Choose **Open score** in the top navigation and select **Moire-Aurora.zip** directly. The ZIP contains four ordinary `.mleko` scores. Stage uses the same WASM module as the original Moiré.

* With motion enabled, click pearl **4** in Stage or focus Stage and press **4**. Its envelope drives the morph to Aurora, a double helix of 192 moving parts.
* Choose **Patch → Scene**, select **aurora**, then press play. Drag the sculpture to orbit it and use the wheel to zoom. Reset the camera with the crosshair. Click a sphere to inspect the declaration controlling that whole row of pearls.
* In the **Buildup** lane, select the last morph. In **Breakdown**, scrub to beat 7. A burst of 184 prisms is in flight. Scrub to beat 10 to see them gather into Aurora.
* Choose **Agents → Load trace** and open [Agent-run.json](examples/Agent-run.json). Press play. Planner starts the buildup, Builder and Inspector trigger drops, then Reviewer triggers the breakdown. The local sample uses synthetic events.

Stage may include motion and flashes. Its **Reduce motion** option changes Stage playback. The Scene preview moves when you play, scrub or manipulate it.

## Author your own scene

| Control | What it edits |
| --- | --- |
| **+ New** | Create a named Entity from Helix, Orbit or Seed. A new entity can be previewed in Solo before it has a cue. |
| **Solo** | Click a shape in the viewport or a declaration under Geometry. An amber outline identifies every instance of the selected part. Select the entity again to edit its ink or duplicate it. |
| **+ Part** | Insert a primitive, a group or a repeat at the root or inside a group or repeat. Adding a child inside a repeat affects every copy. |
| **Inspector** | Edit a primitive’s type, position, size, rotation, colour, finish or glow. Enter numbers or expressions such as `0.13 + 0.06 * kick`. Press Enter or leave the field to check the edit. |
| **Sequence** | Select a cue and play or scrub its section. The pink playhead control is measured in beats. The preview tempo is independent of the loaded recording. |
| **+ Cue** | Choose a section and insertion point, then add a morph, hold or explosion. An explosion creates its matching reassembly. Insert a hold between them to extend the swarm. |
| **Timeline** | Drag an entity onto a cue or choose its target in the inspector. Drag a clip’s right edge in eighths of a beat. The inspector also exposes duration, twist, spread, population and abstraction where supported. The arrows move a cue within its section. |
| **Settings** | Set the initial actor, detector sensitivity, symmetry folds and initial abstraction. |
| **Code** | Opens the selected part, entity definition or cue in its physical file. Use the **Override** link on an imported morph to jump directly to its target in Moire.mleko. Switch back to **Scene** to inspect the edited draft. |

The editor follows the original project structure. New entities go into the scene file so its cues can reference them. Moiré’s first buildup morph has a local target override in Moire.mleko. Its timing and twist live in Midway.mleko. An entity declared only in the entry is available to that override. A normal cue in Midway needs a name in Midway’s own scope.

When a cue brings a new actor into the cast, its diamond appears in **Canvas**. You can connect it to morph or scatter, then connect a pearl pulse to the round signal input. If removing a target would break an existing cable, **Update both** offers a single edit across the affected files. Inspect the suggested actor before accepting.

**Apply project** installs the whole checked draft. Close the panel and start Stage to follow the musical sections of a loaded track. The three lanes are independent responses to detected sections. They do not have a fixed playback order. The preview uses a simulated beat envelope for reactive geometry. It shows the 3D layer with a separate camera. Stage combines the live recording, pearl signals, Milk lighting and other visual layers.

**Save project** downloads a checked draft as source, even before applying. Scene and Canvas each have up to 40 undo steps for consecutive edits in that view. Editing in another view, resetting, applying or loading another project starts fresh history. Scene edits on imported files stay local to the composition. Invalid text remains recoverable in Code while Stage retains the previous successful version.

The first version targets Moiré-style imported projects with section choreography. It supports up to eight participating actors, 256 expanded parts per entity and 64 cues. Raw mesh vertices, faces, lathe profiles, advanced template definitions and shader programs remain in Code. Camera, editor layout, preview tempo and agent trace are temporary. Keep the recording and trace alongside the ZIP.

[Entity and timeline checks](evidence/scene.json) · [Cue edits and diagnostics](evidence/scene-cues.json) · [Local agent replay](evidence/scene-events.json) · [Layout and picking](evidence/scene-layout.json) · [Architecture and event API](COMPILER.md#scene-studio)

## Patch canvas

Choose **Patch** at the top. On a wide screen the actual player stays beside the signal canvas. Click **3 imports** to work in Code first. Everything runs locally from one HTML file, with the original project recording, instruments and Blood/WASM compiler included.


## Rewire Moiré

1. Drag from the round output beside **beat** on Taffeta’s Passages card to the round **scatter** input on Actors. You can also click or tap the two sockets in order. With **Replace** selected the inspector now reads `bind ring.scatter(shards) <- pearls.beat`.
2. Choose **Code**. The editor selects the generated declaration in Moire.mleko. Change `pearls.beat` on that line to `strike * 0.37`. Choose **Canvas** to see the wire from strike return, with its new coefficient in the inspector.
3. Connect the gold **halo** diamond in Cast to the gold diamond under **morph**. Moiré now targets the Orrery sculpture. The numeric morph expression stays intact.
4. Choose **Apply project**. Select **Undo apply** to compare the original. Invalid code stays in the editor and the last working performance continues. Selecting **Save project** downloads the checked draft, even if you have yet to apply it.

## Play the fourth pearl

Choose **Open score** and open [Moire-Four.zip](dist/Moire-Four.zip) directly. Click pearl **4** in Stage or focus the player and press **4**. Its envelope drives Spindle, adds to the prism burst and boosts the light through Milk register q13. The change also follows the fourth passage when playback crosses it. Enable motion to see the effects. The screenshot gallery includes the [canvas and performance checks](dist/Verification.html).

To make this patch yourself, start in the original Moiré. Choose **Key 4** in Passages, select its round output and click **+ Signal**. Name the signal `four` and choose **Create**. In Replace mode, connect four to morph and the spindle diamond to the morph target. Switch to Mix and connect four to scatter and q13. This writes ordinary DSL in the entry file.

```mleko
let four : Signal = pearls[4].pulse
bind ring.morph(spindle) <- four
bind ring.scatter(shards) <- (strike * 0.85) + four
bind backdrop.q13 <- (0.08 + field.level + pearls.pulse * 1.6) + four
```

## Canvas controls

| Gesture | Result |
| --- | --- |
| Connect two round sockets | Route a numeric input or an earlier Signal. Replace rewrites the expression. Mix adds to it, preserving the previous expression in parentheses. |
| Connect two diamonds | Retarget a morph or scatter binding to a member of the linked cast. A new effect needs its numeric connection first. |
| Select a wire, expression or input | Inspect the binding. Use a selector to replace a single reference or adjust an individual number. Edit the expression and choose **Set** to submit it. Use Code for multiline expressions. |
| Select an instrument name in a card header | Choose a compatible replacement for its direct import, or open that instrument in Code. Stage, weave and scene swaps respect local overrides. |
| Choose a key or Milk register | Expose another socket. Registers already written by the conductor are reserved. A new register affects the image when the preset reads it. |
| **+ Signal** | Create a named, typed expression. Selecting a source first pre-fills the expression. |
| **Disconnect** or **Remove** | Remove a binding or an unused Signal. Blood checks that the rest of the patch still compiles. |
| Arrow buttons or **Ctrl/⌘ Z**, **Ctrl/⌘ Shift Z** on the canvas | Undo or redo up to 40 graphical edits. A text edit, apply, reset or new project starts a fresh patch history. |
| Drag a header or empty background | Move a card or pan. Use the wheel or zoom controls for scale. Click the percentage to fit, or **Arrange** to restore the initial layout. Phones also have shortcuts for inputs, signals and outputs. |

Meters show available measurements from the applied Stage. They go idle during edits and in Weave. Select **Apply project** to hear and see a checked draft. Applying keeps the Stage track running and releases outstanding sample voices. Card positions, viewport and history are temporary. The saved project carries the source, including all its wiring. Audio and externally loaded textures remain separate.

The first canvas targets Moiré and related imported compositions. It maps entry-level Signal declarations and Stage and Milk bindings. Choose Scene to edit the geometry and section cues. Code also exposes analysis policy and shader programs. The [compiler notes](COMPILER.md#patch-editor) describe the source mapping and limits. [Canvas tests](evidence/patch.json) · [Graph controls](evidence/patch-tools.json) · [Fourth pearl](evidence/patch-performance.json)

## Try changing instruments during playback

1. Start **Night Current** in Moiré. Choose **3 imports** and open the **Ice.mleko** tab.
2. Choose **Swap stage → Lacquer.mleko**. The project is still playing Ice. Select **Moire.mleko** to see the changed import. The 64-groove override and the other two instruments stay in place.
3. Choose **Apply project** or press **Ctrl/⌘ Enter**. The Stage track continues playing. Try **Dots** to compare Lacquer’s three echoes with Ice’s five. **Undo apply** and **Redo apply** alternate between the two most recent applied versions until another score is loaded or committed.
4. Choose **Save project** or press **Ctrl/⌘ S** in the editor. Open the ZIP directly with **Open score** to recall the project. Its four files now include Lacquer in place of Ice. You can also save a valid draft before applying it.

When the browser is narrower than 1050 pixels the editor uses the full width. **Escape** hides the panel and keeps drafts in memory. Reopen it with the imports button. Each file keeps its cursor and scroll position when you change tabs. The amber dots indicate unapplied changes.

## Make coordinated edits

Select any tab to edit that file. For example, set the surface to 72 lines in Moiré, change Ice’s echo count to four and increase Taffeta to 104 threads. The status shows the compiler’s result for the whole draft. Choose **Apply project** once to commit all three changes. Edits to imported sources in this panel belong to this composition. The original Ice and Taffeta tabs keep their own scores.

Try changing `bind silk.width` to `bind song.width` in Taffeta. The compiler points to the incorrect Track at line 7. Select the message to return to the exact file and token. Playback continues with the last accepted score. **Reset draft** discards all pending edits. If a changed file becomes unlinked, reconnect it or select it and choose **Save file** then **Reset file** before saving the rest.

**Save project** includes each reachable source exactly once, including nested imports. **Save file** downloads the selected source even if it has errors. The project ZIP contains scores only. Reopen your audio recording and any external textures separately. Stage keeps the main track running on apply, releases outstanding sample voices and reloads the visuals. The Weave editor stops its monitor on apply. Changes live in the current page until you save them. A local project should be saved before switching to another score.

[Open the Lacquer example ZIP](dist/Moire-Lacquer.zip) · [See the studio in action](dist/Verification.html) · [Editor tests](evidence/studio.json) · [Live playback and ZIP tests](evidence/studio-live.json) · [Project format](COMPILER.md#studio-projects)

## Compose three instruments

[Moire.mleko](Moire.mleko) is the entry score. It has 42 lines and three imports. Each file also plays independently.

```mleko
import stage from "./Ice.mleko" with (lines: 64)
import weave from "./Taffeta.mleko"
import scene from "./Midway.mleko" with (buildup: spindle)
```

[Ice](Ice.mleko) supplies the grooves, note memories and echo. [Taffeta](Taffeta.mleko) supplies stereo measurements, nine passages and their monitor controls. [Phantom Midway](Midway.mleko) supplies the original Milk preset, lighting, actors and cues. Moiré changes the surface to 64 grooves and redirects the buildup morph to its local Spindle. The entry retains the release and the eight signal bindings.

**Hear an edit propagate.** Select Ice, choose **Edit score**, change `repeats: 5` to `repeats: 3` and apply. Return to Moiré and choose **Dots**. The pitch echoes now follow your edit. This applies while the composition inherits Ice from its tab. A private edit made to Ice inside Moiré takes precedence in that project.

**Open a local project.** Choose **Open score** in the top bar and select a project ZIP or choose `Moire.mleko`, `Ice.mleko`, `Taffeta.mleko` and `Midway.mleko` together in any order. For subfolders, use the adjacent folder icon in browsers with directory selection. Choose a folder with just one connected project. The full development kit contains other independent examples. Select the four files directly if working from the kit.

The HTML embeds one copy of each bundled score. When opening loose files, selected sources take precedence over matching bundled paths. A ZIP must include all dependencies. For reproducible work, include all dependencies. The browser reads the selected files when opened. Reopen them after changing files on disk. Accepted example edits last until you close the page. A failed import keeps the previous performance running. Save the entry and any modified dependencies under their original relative paths.

This version inherits Ice's own five repeats, 0.74 decay and reverse panning. Moiré previously copied Midway's four repeats, 0.54 decay and alternating pan. Each instrument's own file is unchanged. The typed sparkle control takes precedence during Moiré playback, leaving the underlying Milk program intact.

[Read the import contract](COMPILER.md#score-imports) · [Inspect the browser checks](evidence/imports.json)

## Play Moiré

Start **Night Current** or open a local recording. **Moiré** combines Ice's mesh, a 3D scene from Phantom Midway and Taffeta's stereo measurements in one performance. The browser decodes the file and analyses it locally. When the nine numbered pearls appear, try these gestures.

* Let the playhead cross the first amber marker at 0.675 s in the included recording. An attack launches prisms, sends a ripple across the grooves and lights the wheel. The widening at 3.215 s opens the petals. The narrowing at 5.555 s changes the twist and abstraction. Each recording supplies its own timings.
* Click a pearl or press **1–9**. The passage plays from its own start and the picture responds immediately, even when the main transport is paused. The four newest distinct voices can overlap. **Dots** switches the keys to the original notes or captured cuts.
* Choose **Weave** to inspect the stereo field and use **Discover** to change the ranking weights or pin a passage. The horizontal position control moves the start by a sample with the arrow keys. Return to **Stage** to perform the changes. Changing views stops playback.
* Choose **Edit score**, find `strike * 0.85`, change it to `strike * 0.23` and apply. The prisms travel less far while the Ice ripple keeps its original strength. The same compiler and WASM binary run both revisions.

[Open the annotated gallery](dist/Verification.html) · [Read the score](Moire.mleko) · [Learn the signal syntax](COMPILER.md#signal-expressions)

For a smaller example, choose **Open score** and load [Thread](examples/Thread.mleko). Its eight extra lines turn Ice into a stereo-reactive instrument with a playable passage bank.

## Instruments

| Score | What to try |
| --- | --- |
| [Prism](Prism.mleko) | Drop any decodable music recording or scrub through the demo. |
| [Alloy](Alloy.mleko) | Let pulse and bass blend two fixed materials. |
| [Moiré](Moire.mleko) | Start in **Milk +** with the stereo field, membrane, 3D actors and animated Milk preset. |
| [Ice](Ice.mleko) | Start **Night Current** and press **1–9**. Each pitch remembers its latest clip. The echo drives both the sound and the ripples. |
| [Lacquer](Lacquer.mleko) | Switch from Ice while playing and compare the groove count, echo interval and pan. Drop a recording to capture fresh cuts. |
| [Phantom Midway](Midway.mleko) | Use **Milk +** and **Graph** for the layered scene. **B** advances a section when one is available. The entities and graph need WebGL 2. |
| [Taffeta](Taffeta.mleko) | **Discover** lists nine passages. Pin a pearl, try a different focus, or hold **M** for mono and **S** for Side. |
| [Duet](Duet.mleko) | Toggle **Stage** and **Weave** on one compiled score. Pin a pearl in Weave, switch to Stage, and open **Edit score** to inspect the new `place` statement beside the original pitch memory. |

Stage uses the 48 kHz performance clock. Weave retains the decoded recording's sample positions. The last successfully loaded local file follows you between the views. Each view decodes it as needed, so browser codec support and available memory still matter. Switching between views stops playback. Stage can read the hidden Weave analyser throughout a performance.

The player starts with the same Night Current excerpt for the included instruments. **Open score** applies a local `.mleko`. **Edit score** lets you try a draft and save the score. A dot beside an example means you have applied a change in this session. Save it before closing the page. A saved score carries parameter values and manual sample positions. Reopen the same audio alongside it to recall those positions.

The stage can include rapid motion and flashing light. Use **Reduce motion** before starting playback if needed.

## How the performance works

* Blood compiles typed [signal expressions](engine/signals.blood) alongside the existing declarations. The [signal VM](engine/modulation.blood) evaluates the stereo inputs and nine pearl envelopes. The [Stage](src/signals.js) uses the same snapshot for Ice, the actor poses and Milk.
* Moiré links eight destinations with 58 operations. The routing lives in the score and can change while the player is running. The original scores keep their version 3 records. Linked scores use version 4.
* One [Blood parser](engine/score.blood) and [type checker](engine/types.blood) handle the declarations, scopes, events and units. [Duet](Duet.mleko) is a working example of the two memory types side by side.
* The freestanding [WASM module](dist/mleko.wasm) exports `mleko_imports`, `mleko_inspect` and `mleko_compile` for project compilation. An accepted score returns one record identifying Stage, Weave or both. The filename resolves relative paths. The selected capabilities determine which views are available.
* The [shared host](src/engine.mjs) maps source locations and builds the runtime. Draft previews and rejected edits preserve the running plan. The two performance views use the same main WASM instance. Render workers can use separate heaps with the same compiled module.
* The existing JavaScript front ends for Milk archives, equations, shaders, entity bodies and choreography remain in use. They lower those constructs for Blood and the browser renderer. The [compiler notes](COMPILER.md) detail the boundary. The original standalone projects and main app are independent of this kit.

## Check and build

The included build runs on its own. Use Node 24 to check a score, run the tests or repack changes to the host and examples.

```sh
node tools/check.mjs Prism.mleko Alloy.mleko Moire.mleko examples/Thread.mleko Ice.mleko Lacquer.mleko Midway.mleko Taffeta.mleko Duet.mleko
./test.sh
node tools/pack.mjs
```

The packer follows imports from the bundled example scores and includes each referenced file once. You can move an imported file into a subfolder and update the relative import without editing the packer.

To change Blood code, install [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19), Clang and wasm-ld on PATH. The verification build used Blood revision 5e13f0cd and LLVM 19. Run `./build.sh` from the kit. Blood generates a local store in `engine/.blood`.

The optional `./verify-ui.sh` starts with Cascade timeline edits and ZIP export, tests the Prism tag and patch flows, exports Prism.zip and Alloy.zip, then regenerates Prism-Guide.html. If FFmpeg is installed with the codecs listed in [the format test](tests/genre-formats.py), it also checks temporary conversions of the project's own excerpt. It then rebuilds Moire-Aurora.zip through the UI and checks the downloaded score against the example event trace with [tools/rehearse.mjs](tools/rehearse.mjs). See the [clock comparison](evidence/rehearsal.json). It uses Python 3, Playwright and a system Chromium executable on PATH. It loads the packed HTML into an offline page with muted output. It captures the score views, exercises file handoff and playback, and compares the Web Audio output to numeric references. The tests use software WebGL. Performance on a physical GPU remains unmeasured.

[Screenshot gallery](dist/Verification.html) · [Build and regression log](evidence/build.log) · [Moiré checks](evidence/composition.json) · [Analysis tests](evidence/provider.json) · [Player checks](evidence/browser.json) · [File handoff](evidence/handoff.json) · [Stereo transport](evidence/audio.json) · [Original engine fixture](tests/fixtures/parity.json)

## Sources

The Night Current excerpt, note bank and wordmark come from the existing Mleko project. The performance assets, 3D models and DSL examples are from the standalone instrument projects. [License](LICENSE) · [Blood license](licenses/blood/LICENSE) · [Third-party notices](licenses/blood/THIRD-PARTY-NOTICES.md)
