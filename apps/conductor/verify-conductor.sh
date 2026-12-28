#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
python3 -B tests/conductor-audio.py
python3 -B tests/conductor-player.py
python3 -B tests/conductor-hardware.py
python3 -B tests/conductor-panel.py
python3 -B tests/conductor-selector.py
python3 -B tests/conductor-modes.py
python3 -B tests/conductor-studio.py
python3 -B tests/conductor-console.py
python3 -B tests/conductor-inspector.py
python3 -B tests/conductor-banks.py
python3 -B tests/conductor-rehearsal.py
python3 -B tests/conductor-assist.py
python3 -B tests/conductor-scene-tools.py
python3 -B tests/conductor-patch.py
python3 -B tests/conductor-example.py
python3 -B tools/studio-guide.py --patchbay
python3 -B tests/studio-guide.py --patchbay
python3 -B tools/studio-guide.py --console
python3 -B tests/studio-guide.py --console
python3 -B tests/conductor-undo.py
python3 -B tests/conductor-routing.py
python3 -B tests/conductor-surface.py
python3 -B tests/conductor-decks.py
python3 -B tests/conductor-meters.py
python3 -B tests/conductor-tune.py
python3 -B tests/conductor-performance.py
python3 -B tests/conductor-touch.py
if [ "${1:-}" = "--soak" ]; then
  python3 -B tests/conductor-soak.py
  python3 -B tests/conductor-soak.py --cold
fi
echo 'Conductor checks passed.'
