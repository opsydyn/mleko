#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
python3 -B tests/handoff-audio.py
node tools/handoff-report.mjs
python3 -B tests/handoff-report.py
python3 -B tests/handoff-player.py
if [ "${1:-}" = "--soak" ]; then
  python3 -B tests/handoff-soak.py
fi
echo 'Carbon handoff checks passed.'
