# Mleko · Moiré patch canvas

Open [dist/Mleko.html](dist/Mleko.html) in a desktop browser and choose **Patch** at the top. On a wide screen the actual player stays beside the canvas. Click **3 imports** to work in Code first. Everything runs locally from one HTML file, with the original project recording, instruments and Blood/WASM compiler included.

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

The first canvas targets Moiré and related imported compositions. It maps entry-level Signal declarations and Stage and Milk bindings. Edit entity geometry, cue blocks, analysis policy and shader programs through Code. The [compiler notes](COMPILER.md#patch-editor) describe the source mapping and limits. [Canvas tests](evidence/patch.json) · [Graph controls](evidence/patch-tools.json) · [Fourth pearl](evidence/patch-performance.json)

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
| [Moiré](Moire.mleko) | Start in **Milk +** with the stereo field, membrane, 3D actors and animated Milk preset. |
| [Ice](Ice.mleko) | Start **Night Current** and press **1–9**. Each pitch remembers its latest clip. The echo drives both the sound and the ripples. |
| [Lacquer](Lacquer.mleko) | Switch from Ice while playing and compare the groove count, echo interval and pan. Drop a recording to capture fresh cuts. |
| [Phantom Midway](Midway.mleko) | Use **Milk +** and **Graph** for the layered scene. **B** advances a section when one is available. The entities and graph need WebGL 2. |
| [Taffeta](Taffeta.mleko) | **Discover** lists nine passages. Pin a pearl, try a different focus, or hold **M** for mono and **S** for Side. |
| [Duet](Duet.mleko) | Toggle **Stage** and **Weave** on one compiled score. Pin a pearl in Weave, switch to Stage, and open **Edit score** to inspect the new `place` statement beside the original pitch memory. |

Stage uses the 48 kHz performance clock. Weave retains the decoded recording's sample positions. The last successfully loaded local file follows you between the views. Each view decodes it as needed, so browser codec support and available memory still matter. Switching between views stops playback. Stage can read the hidden Weave analyser throughout a performance.

The player starts with the same Night Current excerpt for all four instruments. **Open score** applies a local `.mleko`. **Edit score** lets you try a draft and save the score. A dot beside an example means you have applied a change in this session. Save it before closing the page. A saved score carries parameter values and manual sample positions. Reopen the same audio alongside it to recall those positions.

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
node tools/check.mjs Moire.mleko examples/Thread.mleko Ice.mleko Lacquer.mleko Midway.mleko Taffeta.mleko Duet.mleko
./test.sh
node tools/pack.mjs
```

The packer follows imports from the bundled example scores and includes each referenced file once. You can move an imported file into a subfolder and update the relative import without editing the packer.

To change Blood code, install [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19), Clang and wasm-ld on PATH. The verification build used Blood revision 5e13f0cd and LLVM 19. Run `./build.sh` from the kit. Blood generates a local store in `engine/.blood`.

The optional `./verify-ui.sh` uses Python 3, Playwright and a system Chromium executable on PATH. It loads the packed HTML into an offline page with muted output. It captures the score views, exercises file handoff and playback, and compares the Web Audio output to numeric references. The tests use software WebGL. Performance on a physical GPU remains unmeasured.

[Screenshot gallery](dist/Verification.html) · [Build and regression log](evidence/build.log) · [Moiré checks](evidence/composition.json) · [Analysis tests](evidence/provider.json) · [Player checks](evidence/browser.json) · [File handoff](evidence/handoff.json) · [Stereo transport](evidence/audio.json) · [Original engine fixture](tests/fixtures/parity.json)

## Sources

The Night Current excerpt, note bank and wordmark come from the existing Mleko project. The performance assets, 3D models and DSL examples are from the standalone instrument projects. [License](LICENSE) · [Blood license](licenses/blood/LICENSE) · [Third-party notices](licenses/blood/THIRD-PARTY-NOTICES.md)
