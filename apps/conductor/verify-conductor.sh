#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
python3 -B tests/conductor-audio.py
python3 -B tests/conductor-player.py
if [ "${1:-}" = "--soak" ]; then
  python3 -B tests/conductor-soak.py
  python3 -B tests/conductor-soak.py --cold
fi
echo 'Conductor checks passed.'
