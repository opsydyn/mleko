#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
node tools/check-carbon.mjs >evidence/carbon-sweep.json
python3 -B tests/carbon-audio.py >evidence/carbon-audio.json
python3 -B tests/carbon-player.py >evidence/carbon-player.json
echo "Carbon passed deck, audio and player checks."
if [ "${1:-}" = "--film" ]; then
  python3 -B tests/carbon-motion.py >evidence/carbon-motion.json
  echo "Rendered the silent Carbon preview."
fi
