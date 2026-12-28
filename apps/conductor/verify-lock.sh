#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
python3 -B tests/lock-audio.py
node tools/lock-report.mjs
python3 -B tests/lock-report.py
python3 -B tests/lock-player.py
echo "Carbon beat lock passed all offline browser checks."
