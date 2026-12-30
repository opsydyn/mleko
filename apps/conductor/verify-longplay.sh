#!/bin/sh
set -eu
cd "$(dirname "$0")"
reference="${1:-.}/dist/Carbon-Port.html"
node tools/check.mjs Longplay.mleko
node --test --test-isolation=none tests/carbon-gesture*.test.mjs tests/carbon-trace.test.mjs tests/carbon-port-input.test.mjs tests/carbon-session*.test.mjs tests/take-session.test.mjs tests/project.test.mjs
node tests/port-osc.test.mjs --loopback
node --max-old-space-size=4096 tests/conductor-longplay-stress.mjs
node --max-old-space-size=4096 tests/conductor-longplay-overflow.mjs
python3 -B tests/conductor-longplay-draft.py
python3 -B tests/conductor-trace-player.py --longplay
node tools/check.mjs evidence/ConductorLongplayRecorded.mleko
python3 -B tests/conductor-trace-render.py --longplay --recorded evidence/ConductorLongplayRecorded.mleko --reference "$reference"
