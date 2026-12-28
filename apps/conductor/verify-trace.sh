#!/bin/sh
set -eu
cd "$(dirname "$0")"
reference="${1:-.}/dist/Carbon-Port.html"
node tools/check.mjs Trace.mleko
node --test --test-isolation=none tests/carbon-gesture*.test.mjs tests/carbon-trace.test.mjs tests/carbon-port-input.test.mjs
node tests/port-osc.test.mjs --loopback
python3 -B tests/conductor-trace-player.py
node tools/check.mjs evidence/ConductorTraceRecorded.mleko
python3 -B tests/conductor-trace-render.py --recorded evidence/ConductorTraceRecorded.mleko --reference "$reference"
