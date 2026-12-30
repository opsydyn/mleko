#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
if command -v ffmpeg >/dev/null 2>&1; then
  node tools/check-repeats.mjs >evidence/repeats-audio.json
  node tools/check-variations.mjs >evidence/variation-audio.json
fi
node tools/check-evolve.mjs >evidence/evolve.json
python3 -B tests/variations.py
VARIATION_SCREENSHOT=evidence/VariationsTakes.png python3 -B tests/variation-gestures.py >evidence/variation-gestures.json
node tools/variations-report.mjs
python3 -B tests/variations-guide.py >evidence/variations-guide.json
python3 -B tests/refrain.py
RECALL_SCREENSHOT=evidence/RefrainGestures.png python3 -B tests/refrain-gestures.py >evidence/refrain-gestures.json
node tools/refrain-report.mjs
python3 -B tests/refrain-guide.py >evidence/refrain-guide.json
node tools/check-dynamics.cjs >evidence/dynamics-reference.json
python3 -B tests/dynamics.py
python3 -B tests/momentum-vertices.py Dynamics
python3 -B tests/ensemble.py
python3 -B tests/takes.py Ensemble >evidence/takes.json
node tools/ensemble-report.mjs
python3 -B tests/ensemble-guide.py >evidence/ensemble-guide.json
node tools/check-motion.cjs >evidence/motion-reference.json
node tools/check-momentum.cjs >evidence/momentum-reference.json
python3 -B tests/momentum.py
python3 -B tests/momentum-vertices.py
node tools/momentum-report.mjs
python3 -B tests/momentum-guide.py >evidence/momentum-guide.json
python3 -B tests/continuum.py
node tools/continuum-report.mjs
python3 -B tests/motion.py >evidence/motion.json
python3 -B tests/motion-starter.py >evidence/motion-starter.json
node tools/motion-report.mjs
python3 -B tests/motion-guide.py >evidence/motion-pixels.json
python3 -B tests/adaptive.py >evidence/adaptive.json
node tools/relay-report.mjs
node tools/check-clock.cjs >evidence/clock-reference.json
python3 -B tests/blends.py >evidence/blends.json
node tools/blend-report.mjs
python3 -B tests/blend-guide.py >evidence/blend-pixels.json
python3 -B tests/genre.py >evidence/genre.json
python3 -B tests/genre-render.py >evidence/genre-render.json
if command -v ffmpeg >/dev/null 2>&1; then
  node tests/adaptive-excerpts.mjs >evidence/adaptive-excerpts.json
  python3 -B tests/genre-formats.py >evidence/genre-formats.json
fi
python3 -B tests/scene.py >evidence/scene.json
node tools/rehearse.mjs >evidence/rehearsal.json
python3 -B tests/scene-cues.py >evidence/scene-cues.json
python3 -B tests/scene-events.py >evidence/scene-events.json
python3 -B tests/scene-layout.py >evidence/scene-layout.json
python3 -B tests/patch.py >evidence/patch.json
python3 -B tests/patch-tools.py >evidence/patch-tools.json
python3 -B tests/patch-performance.py >evidence/patch-performance.json
python3 -B tests/studio.py >evidence/studio.json
python3 -B tests/studio-live.py >evidence/studio-live.json
python3 -B tests/imports.py >evidence/imports.json
python3 -B tests/composition.py >evidence/composition.json
python3 -B tests/weave/provider.py >evidence/provider.json
python3 -B tests/browser.py >evidence/browser.json
python3 -B tests/weave/browser.py >evidence/handoff.json
python3 -B tests/weave/transport.py >evidence/audio.json
node tools/genre-report.mjs
python3 -B tests/genre-guide.py >evidence/genre-pixels.json
node tools/report.mjs
cat evidence/blends.json evidence/genre.json evidence/genre-pixels.json evidence/genre-render.json evidence/rehearsal.json evidence/scene.json evidence/scene-cues.json evidence/scene-events.json evidence/scene-layout.json evidence/patch-performance.json evidence/patch.json evidence/patch-tools.json evidence/studio.json evidence/studio-live.json evidence/imports.json evidence/composition.json evidence/provider.json evidence/browser.json evidence/handoff.json evidence/audio.json
