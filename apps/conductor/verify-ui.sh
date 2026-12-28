#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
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
node tools/report.mjs
cat evidence/rehearsal.json evidence/scene.json evidence/scene-cues.json evidence/scene-events.json evidence/scene-layout.json evidence/patch-performance.json evidence/patch.json evidence/patch-tools.json evidence/studio.json evidence/studio-live.json evidence/imports.json evidence/composition.json evidence/provider.json evidence/browser.json evidence/handoff.json evidence/audio.json
