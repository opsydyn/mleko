#!/bin/sh
# Pass the previous Cue kit directory to measure against its published build.
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
node --test --test-isolation=none tests/take-*.test.mjs tests/cue-*.test.mjs
python3 -B tests/conductor-take-recorder.py --file
for suite in recorder limits storage relay files player; do
  python3 -B "tests/conductor-take-$suite.py"
done
python3 -B tests/conductor-mix.py --take --reference "${1:-.}/dist/Carbon-Cue.html"
