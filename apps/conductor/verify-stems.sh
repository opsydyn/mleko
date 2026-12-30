#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
node tools/stems-report.mjs
python3 -B tests/stems-report.py
python3 -B tests/stems-audio.py
python3 -B tests/stems-art.py
python3 -B tests/stems-player.py
if [ "${1:-}" = "--soak" ]; then
  python3 -B tests/handoff-soak.py --stems
fi
echo 'Stems checks passed.'
