#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
node tools/check-absence.mjs >evidence/absence.json
python3 -B tests/rest-transport.py >evidence/rest-transport.json
python3 -B tests/rest-player.py >evidence/rest-player.json
node tools/rest-report.mjs
python3 -B tests/rest-guide.py >evidence/rest-guide.json
echo "Rest passed waveform, transport, player and comparison checks."
