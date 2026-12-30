#!/bin/sh
# Optional argument points to an unpacked Phase 3 kit.
set -eu
cd "$(dirname "$0")"
node --test --test-isolation=none tests/relay-*.test.mjs tests/handoff-*.test.mjs
for suite in files live editor audio; do
  python3 -B "tests/conductor-relay-$suite.py"
done
if [ "$#" -gt 0 ]; then
  python3 -B tests/conductor-mix.py --reference "$1/dist/Carbon-Conductor.html"
else
  python3 -B tests/conductor-mix.py
fi
python3 -B tests/conductor-deadlines.py
python3 -B tests/conductor-selector.py
