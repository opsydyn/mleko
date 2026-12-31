#!/bin/sh
# With a Phase 4 kit alongside, pass its directory to compare original audio.
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
node --test --test-isolation=none tests/cue-*.test.mjs tests/carbon-stretch.test.mjs tests/relay-clock.test.mjs
for suite in player phones meter tap loops; do
  python3 -B "tests/conductor-cue-$suite.py"
done
if [ "$#" -gt 0 ]; then
  reference="$1/dist/Carbon-Conductor.html"
else
  reference="dist/Carbon-Conductor.html"
fi
python3 -B tests/conductor-mix.py --cue --reference "$reference"
python3 -B tests/conductor-relay-live.py
