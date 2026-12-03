# Mix two decks into one Program picture

Design accepted, 2026-12-03.

![Deck A and Deck B playing, with their teal and amber presets blended in one Program screen above the mixer.](assets/dj-mode-program-mix.png)

Each deck owns a local track, playhead, cue points, tempo and MilkDrop preset. The central Program monitor shows the picture sent to the audience. In the figure the crossfader is at centre and headphone cue is on B. The track names, routing and generated Program still illustrate a performance.

## Decision

Player and DJ are views of one running session. Deck A carries the current Player track into DJ mode. A shared audio context clocks both transports. The channel mixer feeds one master, with private pre-fader cue available on a verified multichannel route. Ordinary stereo supports practice. An analysis-only line input retains its existing role.

Each preset advances its own feedback history from its deck's audible-time PCM. A linked crossfader controls the master audio balance and the opacity of the two images. Holding or reversing it mid-transition preserves both histories. A rejected file leaves its deck's current selection available. Fullscreen presents the clean Program.

Two permanent video monitors would show each source individually and still require a third view to judge the transition. One Program monitor gives that space to the picture the audience sees. Rendering both presets during overlap still costs two graphs plus composition. A same-deck replacement renders its candidate before a 450 ms dissolve from a snapshot of the outgoing picture. This bounds the number of continuously running preset simulations at two.

Audio owns deck timing and the output-clock crossfader history. The UI owns control gestures. The Program renderer samples the audible position of the crossfader on each draw. At a centred fader each audio channel contributes a gain of about 0.707 and each image contributes half the linear-light result. Correlated audio can gain 3 dB at that point. The master meters show the resulting level. Track analysis runs in a worker so preparing a deck can overlap the performance.

## Disco mode

The DJ can expand the same Program surface with a compact overlay. The deck buttons and crossfader dispatch the existing DJ actions. H hides or restores the controls, and the reveal button stays reachable by touch or keyboard. Leaving fullscreen restores the desk and focus to the entry button. If the browser declines native fullscreen, Disco fills the page viewport. The audience-only fullscreen action remains available beside Disco mode. [Approved design](assets/disco-mode-controls.png)

Open the [interactive mockup](../design/disco-mode/index.html) and press H to switch between the two approved states. [Controls visible](../design/disco-mode/controls-visible.png) · [Controls hidden](../design/disco-mode/controls-hidden.png)

## Verification

Exercise replacement, cue isolation, fader endpoints, midpoint and reversal, then switch views during playback. Compare the real mixed pixels, captured audio and frame intervals. Record timing and drift with demanding presets at 1080p. The existing single-deck results provide the comparison baseline. [Platter playback](0004-platter-playback.md) · [Effect audio ownership](0006-audio-in-idiomatic-effect.md) · [GPU resources](0007-gpu-packages-rework.md) · [Single-deck measurements](../../verification/audio-sync/LONG-RUN.md)
