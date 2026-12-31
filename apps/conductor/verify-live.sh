#!/bin/sh
# Rebuild the standalone player from the shipped modules, then exercise
# clock, storage and codec failures as well as a real browser capture.
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
node tools/check.mjs Live.mleko
node tools/pack-carbon.mjs --live-only
node --test --test-isolation=none tests/live-*.test.mjs tests/cinema-*.test.mjs \
  tests/duplex-*.test.mjs tests/take-*.test.mjs tests/carbon-gesture*.test.mjs \
  tests/carbon-trace.test.mjs
python3 -B tests/conductor-live-art.py
python3 -B tests/conductor-live-recovery.py
python3 -B tests/conductor-live.py --loop --seconds "${SECONDS_LIVE:-60}" --report evidence/live-capture.json
