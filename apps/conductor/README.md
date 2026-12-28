# Mleko · Moiré and linked instruments

Open [dist/Mleko.html](dist/Mleko.html) in a current desktop browser. The single HTML includes the Blood engine, the original project recording, the instruments and the score editors. Everything runs locally. No server, npm install or checkout of the main app is needed.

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

## How phase 2 works

* Blood compiles typed [signal expressions](engine/signals.blood) alongside the existing declarations. The [signal VM](engine/modulation.blood) evaluates the stereo inputs and nine pearl envelopes. The [Stage](src/signals.js) uses the same snapshot for Ice, the actor poses and Milk.
* Moiré links eight destinations with 58 operations. The routing lives in the score and can change while the player is running. The original scores keep their version 3 records. Linked scores use version 4.
* One [Blood parser](engine/score.blood) and [type checker](engine/types.blood) handle the declarations, scopes, events and units. [Duet](Duet.mleko) is a working example of the two memory types side by side.
* The freestanding [WASM module](dist/mleko.wasm) exports a single `mleko_compile`. An accepted score returns one record identifying Stage, Weave or both. The title and filename have no role in compilation or choosing the renderer.
* The [shared host](src/engine.mjs) maps source locations and builds the runtime. Draft previews and rejected edits preserve the running plan. The two performance views use the same main WASM instance. Render workers can use separate heaps with the same compiled module.
* The existing JavaScript front ends for Milk archives, equations, shaders, entity bodies and choreography remain in use. They lower those constructs for Blood and the browser renderer. The [compiler notes](COMPILER.md) detail the boundary. The original standalone projects and main app are independent of this kit.

## Check and build

The included build runs on its own. Use Node 24 to check a score, run the tests or repack changes to the host and examples.

```sh
node tools/check.mjs Moire.mleko examples/Thread.mleko Ice.mleko Lacquer.mleko Midway.mleko Taffeta.mleko Duet.mleko
./test.sh
node tools/pack.mjs
```

To change Blood code, install [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19), Clang and wasm-ld on PATH. The verification build used Blood revision 5e13f0cd and LLVM 19. Run `./build.sh` from the kit. Blood generates a local store in `engine/.blood`.

The optional `./verify-ui.sh` uses Python 3, Playwright and a system Chromium executable on PATH. It loads the packed HTML into an offline page with muted output. It captures the score views, exercises file handoff and playback, and compares the Web Audio output to numeric references. The tests use software WebGL. Performance on a physical GPU remains unmeasured.

[Screenshot gallery](dist/Verification.html) · [Build and regression log](evidence/build.log) · [Moiré checks](evidence/composition.json) · [Analysis tests](evidence/provider.json) · [Player checks](evidence/browser.json) · [File handoff](evidence/handoff.json) · [Stereo transport](evidence/audio.json) · [Original engine fixture](tests/fixtures/parity.json)

## Sources

The Night Current excerpt, note bank and wordmark come from the existing Mleko project. The performance assets, 3D models and DSL examples are from the standalone instrument projects. [License](LICENSE) · [Blood license](licenses/blood/LICENSE) · [Third-party notices](licenses/blood/THIRD-PARTY-NOTICES.md)
