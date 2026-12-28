#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
node tools/check.mjs Duplex.mleko
node --test --test-isolation=none tests/duplex-*.test.mjs tests/carbon-gesture*.test.mjs tests/carbon-trace.test.mjs tests/carbon-port-input.test.mjs tests/carbon-session*.test.mjs tests/take-*.test.mjs tests/project.test.mjs
node tests/duplex-recorder-stream.mjs
node --max-old-space-size=256 tests/duplex-session-rf64.mjs > evidence/conductor-duplex-rf64.json
cat evidence/conductor-duplex-rf64.json
python3 -B tests/conductor-duplex-endurance.py
python3 -B tests/conductor-duplex-player.py
node tools/check.mjs evidence/ConductorDuplexRecorded.mleko
python3 -B tests/conductor-duplex-local.py
