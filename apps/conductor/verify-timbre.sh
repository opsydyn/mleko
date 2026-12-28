#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
node tools/timbre-measure.mjs
node tools/timbre-report.mjs
python3 -B tests/timbre-report.py
python3 -B tests/handoff-audio.py --timbre
python3 -B tests/timbre-switch.py
python3 -B tests/handoff-player.py --timbre
if [ "${1:-}" = "--soak" ]; then
  python3 -B tests/handoff-soak.py --timbre
fi
echo 'Timbre checks passed.'
