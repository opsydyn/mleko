#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
python3 -B tests/counterpoint-audio.py
python3 -B tests/counterpoint-art.py
python3 -B tests/counterpoint-player.py
if [ "${1:-}" = "--soak" ]; then
  python3 -B tests/counterpoint-soak.py
fi
echo 'Counterpoint checks passed.'
