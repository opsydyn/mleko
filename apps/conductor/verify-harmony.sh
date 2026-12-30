#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
python3 -B tests/harmony-audio.py
node tools/harmony-report.mjs
python3 -B tests/harmony-report.py
python3 -B tests/harmony-player.py
if [ "${1:-}" = "--soak" ]; then
  python3 -B tests/lock-soak.py --harmony
fi
echo 'Carbon harmonic checks passed.'
