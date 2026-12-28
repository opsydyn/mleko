#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
python3 -B tests/imports.py >evidence/imports.json
python3 -B tests/composition.py >evidence/composition.json
python3 -B tests/weave/provider.py >evidence/provider.json
python3 -B tests/browser.py >evidence/browser.json
python3 -B tests/weave/browser.py >evidence/handoff.json
python3 -B tests/weave/transport.py >evidence/audio.json
node tools/report.mjs
cat evidence/imports.json evidence/composition.json evidence/provider.json evidence/browser.json evidence/handoff.json evidence/audio.json
