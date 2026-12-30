#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
python3 -B tests/phrase-audio.py
node tools/phrase-report.mjs
python3 -B tests/phrase-report.py
python3 -B tests/phrase-player.py
if [ "${1:-}" = "--soak" ]; then
  python3 -B tests/lock-soak.py --phrase
fi
echo 'Carbon phrase checks passed.'
