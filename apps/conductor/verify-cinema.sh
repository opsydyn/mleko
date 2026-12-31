#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
node tools/check.mjs Cinema.mleko
CINEMA_LONG_MUX=1 node --test --test-isolation=none tests/cinema-*.test.mjs tests/duplex-*.test.mjs tests/carbon-gesture*.test.mjs tests/carbon-trace.test.mjs tests/carbon-port-input.test.mjs tests/carbon-session*.test.mjs tests/take-*.test.mjs tests/project.test.mjs
node --max-old-space-size=192 tests/cinema-long.mjs
python3 -B -u tests/conductor-duplex-player.py --cinema
node tools/check.mjs evidence/ConductorCinemaRecorded.mleko
node tests/cinema-example.mjs
python3 -B -u tests/conductor-cinema-compat.py
python3 -B -u tests/conductor-duplex-local.py --cinema
