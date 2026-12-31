#!/bin/sh
# Run from a checkout or extracted kit with Node 24, Python Playwright,
# Chromium, ffmpeg and ffprobe. All generated test audio stays local.
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
if [ -d /dev/shm ] && [ -w /dev/shm ] && [ "$(df -Pk /dev/shm | awk 'END {print $4}')" -gt 1048576 ]; then
  export TMPDIR=/dev/shm
fi
node tools/build-perform.mjs
sh test.sh >evidence/regression.txt 2>&1 || { tail -80 evidence/regression.txt; exit 1; }
tail -18 evidence/regression.txt
node tests/continuous-stream-bench.mjs 60 >evidence/continuous-stream-bench.json
node tests/continuous-stream-bench.mjs 300 >evidence/continuous-stream-five-minutes.json
if [ "${LONG_SOURCE:-0}" = 1 ]; then
  node tests/continuous-stream-bench.mjs 1800 >evidence/perform-stream-half-hour.json
fi
python3 -B tests/safeguard-playback.py >evidence/safeguard-playback.json
python3 -B tests/safeguard-movie-cache.py >evidence/safeguard-movie-cache.txt
python3 -B tests/continuous-file.py
python3 -B tests/perform.py
python3 -B tests/perform-midi.py
python3 -B tests/perform-handoff.py
python3 -B tests/perform-live.py
AUDIENCE_CHECK=1 python3 -B tests/perform-live.py
python3 -B tests/perform-render.py
python3 -B tests/conductor-live.py --loop --seconds "${SECONDS_LIVE:-60}" --report evidence/perform-loop.json
LONG=1 REPORT=evidence/perform-rotation.json python3 -B tests/continuous.py
RACES=1 REPORT=evidence/perform-races.json python3 -B tests/continuous.py
CRASH=1 MOVIE=1 REPORT=evidence/perform-recovery.json python3 -B tests/continuous.py
python3 -B tests/safeguard-quota.py
python3 -B tests/safeguard-restart.py
python3 -B tests/safeguard-recovery.py
python3 -B tests/conductor-live-recovery.py
session_dir=$(mktemp -d)
python3 -B tests/conductor-live.py --loop --disk --seconds 6 --report evidence/perform-disk.json --session "$session_dir/recording.mleko-session"
python3 -c 'from pathlib import Path; import sys; f=Path(sys.argv[1]); f.unlink(); f.with_suffix(".mleko").unlink(); f.parent.rmdir()' "$session_dir/recording.mleko-session"
LIVE=1 REPORT=evidence/perform-swap.json python3 -B tests/continuous.py
python3 -B tests/safeguard-motion.py >evidence/safeguard-motion.json
python3 -B tests/perform-evidence.py
