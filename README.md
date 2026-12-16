<h1 align="center">
  <img src="docs/readme/hat.svg" width="58" alt="">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/wordmark-cream.svg">
    <img src="docs/readme/wordmark.svg" width="196" alt="Mleko">
  </picture>
</h1>

<p align="center">
  <em>a little of the old ultra-effect.</em>
</p>

<p align="center">
  <a href="https://mleko.opsydyn.xyz/">Open Mleko</a> ·
  <a href="https://mleko.app/">Visit mleko.app</a> ·
  <a href="https://effect-knobs.opsydyn.xyz/">Explore Effect Knobs</a> ·
  <a href="ROADMAP.md">Roadmap</a>
</p>

Mleko is a music visualiser and two-deck DJ desk for WebGPU browsers. Play a local track with a MilkDrop preset, mix two decks or patch visuals together in the Rack. The crossfader blends the sound and the picture.

[![Mleko in DJ mode with both decks playing, the mixer between them and the live Program picture above](docs/readme/dj-desk.png)](https://mleko.opsydyn.xyz/?mode=dj)

Open [DJ](https://mleko.opsydyn.xyz/?mode=dj), [Rack](https://mleko.opsydyn.xyz/?mode=rack) or [Player](https://mleko.opsydyn.xyz/?mode=player) directly. [Share a view](#share-a-view) without sharing your tracks.

[Tutorial](#tutorial) · [How-to guides](#how-to-guides) · [Folder structure](#folder-structure) · [Package guides](#package-guides) · [Explanation](#explanation) · [Credits](#credits)

## Tutorial

### Run

Use Node 24.15.0 and Bun 1.4.4 (pinned in [`.prototools`](.prototools)) and a browser with WebGPU on localhost.

```sh
shasum -a 256 -c vendor/pleat/SHA256SUMS
bun install --frozen-lockfile
bun run dev --host 127.0.0.1 --port 5202 --strictPort
```

Open [the Player](http://127.0.0.1:5202/) and wait for **Ready**. Click the Mleko wordmark to switch between themes. Each theme opens with its own preset.

Choose **Rack** to route the pictures from three Milk modules to Main and two monitors. Main starts with a mix of A and B. Patch Beat into the mix fade to move between them in time with a track. The sockets work with a pointer or keyboard.

### Ibiza Afterglow

In the **Standard** theme, choose **Demo** to mix two synthesised tracks on the DJ desk. Switch to **Player** and press **Play** to hear Deck A on its own, or **Pause** to stop both decks. The waves below the sun move with the music. To use the same visual with your own track, load [Afterglow.milk](apps/playground/src/brand/afterglow.milk).

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/ibiza-afterglow.png">
    <img src="docs/readme/ibiza-afterglow.gif" width="630" alt="Ibiza Afterglow in Mleko. A golden sun hangs over rippling pink waves as violet and blue beams sweep the sky.">
  </picture>
</p>

### First Light test scene

Use `/?probe&clock=manual`. Step advances one frame and Reset clears history. Add `&source=recorded` to replay the captured native signals. Use `/?scene=triangle` for a scene without audio.

## How-to guides

### Use your own files

Choose **MP3 audio**, wait for the track to load and press **Play**. Drag one local `.milk` file anywhere onto the visualiser or its controls to apply it. You can also use the **MilkDrop preset** picker. You can select either file first, change the preset during playback or play an MP3 against the built-in First Light scene. Both files stay in the browser. Decoded MP3s are held in memory for the session. Pause, Step and Reset control the audio playhead and the visual together.

During playback the meters and both MilkDrop renderers read the stereo output after the platter, filter and level fader. Normal Play eases up to speed and then copies the decoded samples exactly. A paused step or cue previews the selected position in the file. Plugging in **Line in** switches the picture and meters to the external input. That input keeps driving the picture when a local track loads or ends, and is never routed to the speakers. [Playback and sync measurements](verification/audio-sync/RESULTS.md)

Choose **Disco mode** above the DJ Program picture for fullscreen playback with both deck transports and the linked crossfader. Press **H** or use **Hide controls** and **Show controls** to toggle the strip. **Esc** or **DJ desk** returns to the decks. The adjacent fullscreen icon still opens the clean audience picture.

To match tempos, press **Match A** on Deck B or **Match B** on Deck A. The receiving deck moves its tempo fader once, using the other deck’s current local BPM, beat count and pitch setting. Check the ½× / 2× beat count if the detected tempo sounds wrong. Match works within the ±8% fader range and preserves your cue point. Use the nudge buttons to bring the kicks together by ear. Changing platter speed also changes musical pitch.

[Night Current](packages/night-current/README.md) and [Afterglow](packages/afterglow/README.md) are reference projects for the [offline music engine](packages/music-engine/README.md). Run `bun --filter @mleko/music-engine verify:references` to rebuild both records in temporary directories and check the original SHA-256 manifests. Full renders are separate from the fast workspace tests.

### DJ mode

Open the playground and choose **DJ**. A track already loaded in Player is Deck A. Load an MP3 and a MilkDrop preset on either deck. Play each independently, adjust its tempo with the pitch fader, and hold a nudge button for a temporary bend. A hot cue stores the current audible position on first press and returns to it on subsequent presses. Cue points belong to the loaded track. The BPM reading follows the local tempo where the analysis finds it. If the detector counts half-time or double-time, change **Beat count** to correct the reading independently of pitch.

The central crossfader mixes the audio and the Program picture. Double-click it for the centre detent. Use the Program fullscreen control for a clean audience display. Switching back to Player keeps the mix running and identifies the audible decks. Its transport controls Deck A.

On a destination exposing four discrete output channels, enable headphones to route stereo master to 1–2 and private cue to 3–4. Cue/master blend and headphone level are independent of the master. Stereo destinations support mixing through the main output. [Approved layout and routing decision](docs/adr/0008-dj-mode-program-output.md)

### Share a view

Switch to DJ, Rack or Player and copy the URL. Back and Forward change views while keeping your decks loaded. Refreshing opens the selected view again with an empty session. Opening a shared link never starts Demo.

[Preview artwork and metadata](docs/social-sharing.md) describes how to check what a shared link shows.

Other URL options carry over when you switch views. For example, `/?mode=player&library` opens the Player with the Library key visible. See the [playground query reference](apps/playground/README.md#reference) for all view names.

### Music library

The Player shows its music library only when asked. Add `?library` to the address for the Library key, which connects to one of Mleko's own servers with a key, or to Navidrome with a username and password. Without it the Player is as it was before there was a library. [ADR 0016](docs/adr/0016-music-source.md) · [ADR 0019](docs/adr/0019-who-is-asking.md)

### Player rendering options

The Player starts in Authentic. Open [Enhanced](http://127.0.0.1:5202/?profile=enhanced) on a local Player running on port 5202 to try floating-point feedback. Enable optional display smoothing with `?profile=enhanced&aa=display`. It smooths high-contrast edges after compositing and adds a 31.64 MiB colour target at 4K. For programmable scenes, try [reference feedback](docs/adr/0014-resolution-independent-rendering.md) with `?profile=enhanced&scale=reference`. This keeps the simulation at a 1080-pixel short side even on a 4K display. Remove the query to return to Authentic. [ADR-0013](docs/adr/0013-enhanced-milkdrop-rendering.md) describes the limits and measurements.

[Balanced](http://127.0.0.1:5202/?profile=enhanced&scale=reference&feedback=balanced) retains fine feedback and adds 25% of its detail to the displayed image before the preset composite. It runs on programmable Player scenes when both canvas dimensions are exactly twice the reference dimensions, such as 3840×2160 over 1920×1080. Other sizes use reference feedback. At 4K it adds about 190 MiB of colour textures. Remove `&feedback=balanced` to use the approved grid alone. [Measurements and trade-offs](verification/mleko-balanced/RESULTS.md)

### Verify

Run `bun run ci:affected HEAD~1 HEAD` to preview checks and Cloudflare candidates for the latest commit. Add `--check` to run the checks. On pushes to `main`, [GitHub Actions](.github/workflows/ci.yml) verifies affected sites before deploying them to Cloudflare. Pull requests and manual replays only preview deployment candidates. The [hosting guide](infra/README.md#check-the-deployment-matrix) covers the change matrix, hardware verification and shared worktree cache.

For quick feedback run `bun run typecheck`, `bun run lint`, `bun run format`, `bun run dead-code` and `bun run test`. The full gate also checks generated OpenSubsonic sources, infrastructure types, the deployment guard, the installed Effect Knobs tarball and all three apps in Chrome. It runs locally with `MLEKO_URL` unset and ports 48761–48763 free.

The optional Navidrome integration tests need Docker Compose, FFmpeg and a free local port 4533. Run `bun run --cwd packages/opensubsonic-effect test:navidrome`, then `bun run --cwd packages/opensubsonic-effect navidrome:down` to remove the fixture server. The default suite skips these tests when `OPENSUBSONIC_NAVIDROME_URL` is unset.

Install Chrome and Playwright's recorder (`bun x playwright install ffmpeg` if needed), then run `bun run check` for the Moon workspace gate. Use `bun run check --force` for a fresh run of every check, including the production build and hardware browser tests. The qualification requires an actual hardware WebGPU adapter. Default tests use the retained native reference. Fresh screenshots, comparison reports, measurements and video appear in `apps/playground/test-results/`. [Captured evidence](verification/RESULTS.md) · [Acceptance criteria](verification/criteria.md)

To regenerate the independent native reference on macOS, install Xcode Command Line Tools, CMake and Python 3. This command downloads a checksum-pinned projectM source package, instruments its clock and hue offsets, and runs it in a separate executable. The comparison uses the original preset bytes. Mleko runs its authored Effect UI composition in the browser.

```sh
reference_dir=$(mktemp -d)
MLEKO_ALL_FRAMES=1 bash verification/native/build.sh "$reference_dir"
MLEKO_REFERENCE_DIR="$reference_dir" bun run check --force
```

For a five-checkpoint native run, omit `MLEKO_ALL_FRAMES`. The retained five reference PNGs and signal file can be compared byte-for-byte on the recorded environment. Pixel thresholds are used for comparisons across renderers. First Light is qualified with synthetic and recorded input. The programmable corpus has a separate fixed-clock comparison. [Corpus verification](verification/programmable/RESULTS.md)

### Effect linting

`bun run lint` applies the recommended and strict Effect UI rules from [Oxlint Effect](https://github.com/opsydyn/oxlint-effect) 2.7.0. The additional strict DDD preset is opt-in and remains outside the gate. [The configuration](oxlint.config.ts) lists the workspace exceptions and the stricter rules for Effect Knobs and the showcase and promo sources.

To audit a deferred rule, remove its workspace `"off"` entry in a scratch checkout and run `bun run lint`. This restores the preset’s options and keeps file-specific overrides in place. For a full audit, remove all 23 workspace exceptions while retaining the overrides. On 12 December 2026 the audit found 2,824 diagnostics, led by `prefer-extracted-concept` and `no-return-in-arrow`.

## Reference

### Folder structure

```text
.
├── apps/
│   ├── playground/           Player, DJ desk and Rack
│   ├── promo/                Mleko website
│   └── showcase/             Interactive control examples
├── packages/
│   ├── audio/                Playback, mixing and signal analysis
│   ├── effect-knobs/         Effect UI controls and MIDI
│   │   └── fixture/          Standalone tarball consumer
│   ├── music-engine/         Headless C++17 synthesis and mixing
│   ├── night-current/        Techno reference project
│   ├── afterglow/            Trance reference project
│   ├── opensubsonic-effect/  Media server client
│   ├── ui-webgpu/            Effect UI scene vocabulary and host
│   ├── webgpu/               Device sessions and render graph
│   └── mleko/                MilkDrop interpreter and visuals
├── infra/
│   ├── mleko/                Player hosting
│   ├── promo/                Website hosting and redirects
│   └── showcase/             Showcase hosting
├── docs/
│   ├── adr/                  Architecture decisions
│   ├── design/               Design references
│   └── plans/                Implementation plans
├── vendor/pleat/             Pinned source tarballs and checksums
├── verification/             Fixtures, native references and results
└── .moon/                    Workspace tasks and cache inputs
```

### Package guides

| Package                                                                  | Responsibility                                                                               |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| [`packages/ui-webgpu`](packages/ui-webgpu/README.md)                     | Effect UI vocabulary, keyed host nodes, ordered render commits                               |
| [`packages/webgpu`](packages/webgpu/README.md)                           | Scoped canvas/device lifetime, retained pipelines, render targets, scheduling and submission |
| [`packages/audio`](packages/audio/README.md)                             | Stereo PCM, spectral analysis and waveform alignment                                         |
| [`packages/mleko`](packages/mleko/README.md)                             | Preset interpretation, visual composition, WGSL and audio-to-uniform bindings                |
| [`packages/effect-knobs`](packages/effect-knobs/README.md)               | Audio controls, displays, panels and MIDI support                                            |
| [`packages/opensubsonic-effect`](packages/opensubsonic-effect/README.md) | OpenSubsonic client, generated API and streaming support                                     |
| [`packages/music-engine`](packages/music-engine/README.md)               | Standalone instruments, DSP, effects and offline rendering                                   |
| [`packages/night-current`](packages/night-current/README.md)             | Techno score, arrangement and reference checks                                               |
| [`packages/afterglow`](packages/afterglow/README.md)                     | Trance score, patch bank and reference checks                                                |
| [`apps/playground`](apps/playground/README.md)                           | Mleko Player, DJ desk and Rack (`bun run dev`)                                               |
| [`apps/showcase`](apps/showcase/README.md)                               | Interactive Effect Knobs examples (`bun run showcase`)                                       |
| [`apps/promo`](apps/promo/README.md)                                     | Mleko website (`bun run promo`)                                                              |
| [`infra`](infra/README.md)                                               | Cloudflare stacks for the three apps                                                         |

Each package guide follows [Diátaxis](https://diataxis.fr/). Start with the tutorial, follow a how-to guide for a specific task, look up the interface in the reference or read the explanation for design context.

The [consumer fixture](packages/effect-knobs/fixture/README.md) verifies the installed control library. Each site has a hosting guide for its stack — [Player](infra/mleko/README.md), [showcase](infra/showcase/README.md) and [promo](infra/promo/README.md).

### Preset compatibility

Use **Example .milk** to download a working preset. The First Light path supports the stereo line renderer (`nWaveMode=7`, `bTexWrap=0`, `fGammaAdj=1`), waveform colour, alpha, smoothing, additive and thick lines, borders, centre darkening, decay, warp, rotation and zoom. Numbered per-frame assignments can set `zoom`, `rot` or individual `wave_r/g/b` channels using numbers, `time`, `bass_att`, arithmetic, parentheses, `sin`, `cos` and `abs`. Each entry takes one assignment. This fixed-function path also supports the captured First Light signal replay. [File-loading decision](docs/adr/0002-local-files.md)

Programmable presets can supply stateful equations, a warp mesh, custom shapes and waves, and authored warp and composite shader bodies. Mleko translates supported shader operations into WGSL and checks each pipeline before switching the scene. Import diagnostics preserve the active visual and audio. This path accepts local MP3 playback and the synthetic stereo fixture. [Programmable preset architecture](docs/adr/0003-programmable-milk.md) · [Measured compatibility](verification/programmable/RESULTS.md)

Classic presets can use the default waveform modes, stereo spectrum data, feedback-textured shapes, motion vectors, gamma, colour filters and video echo. Each file is checked when loaded. The original MilkDrop collection is tracked preset by preset against native projectM. [Original-preset results and screenshots](verification/classic/RESULTS.md)

## Explanation

### Architecture

[How Mleko renders with Effect UI and WebGPU](docs/explanation/effect-ui-renderer.md) follows a click from an HTML button to a GPU buffer, then shows how the Player turns audio into moving pictures.

The First Light view declares four keyed passes. The GPU host executes them in scene order. The frame clock moves signal data directly into reusable arrays. Pausing, resuming and stepping act on the same scoped session. The workspace shares one Bun lockfile and imports Effect UI from Effect 4.2.1. [Architecture decision](docs/adr/0001-first-light.md)

The controls use Effect UI. The Player uses two hosts. The HTML host handles controls and the WebGPU host presents the picture. [Effect Knobs](packages/effect-knobs/README.md), the [Player and DJ layouts](apps/playground/src/styles/index.ts) and the [showcase](apps/showcase/src/layouts/Shell.astro) use Pleat. See [how to compare production builds locally](verification/pleat/LAYOUTS.md). The GPU vocabulary lets a scene describe meshes and render passes independently of the HTML layout. See [the GPU design](docs/adr/0007-gpu-packages-rework.md).

## Credits

Thank you to **Ryan Geiss** for creating [MilkDrop for Winamp](https://www.geisswerks.com/milkdrop/). One of the joys of MilkDrop was finding a preset you loved, opening its equations and changing one number to see what the music would do next.

To the **preset artists** who shared their work and remixed each other’s ideas, thank you. The credits on _Machine Code (Relief Block Mix)_ alone tell a story of collaboration between Stahlregen, Boz, Eo.S, Geiss, Phat, Rovastar and Zylot.

The [projectM](https://github.com/projectM-visualizer/projectm) contributors brought MilkDrop to an open-source, cross-platform renderer. Their renderer is our reference for details as small as the curve of a wave or the fading edge of a trail. We [compare Mleko’s output with native projectM](verification/classic/RESULTS.md) across 552 original presets.

A tip of the hat to [Butterchurn](https://github.com/jberg/butterchurn) for bringing MilkDrop to the browser with WebGL long before Mleko’s first WebGPU frame.
