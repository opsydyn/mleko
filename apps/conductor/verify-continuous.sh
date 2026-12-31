#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
node tools/check.mjs Live.mleko
node tools/pack-carbon.mjs --live-only
node --test --test-isolation=none tests/continuous-*.test.mjs tests/cinema-session.test.mjs tests/safeguard-storage.test.mjs
node tests/continuous-stream-bench.mjs 60 >evidence/continuous-stream-bench.json
node tests/continuous-stream-bench.mjs 300 >evidence/continuous-stream-five-minutes.json
shots=$(mktemp -d)
SHOTS="$shots" LONG=1 python3 -B tests/continuous.py
mv "$shots/capture.png" evidence/continuous-capture.png
mv "$shots/list.png" evidence/continuous-list.png
rmdir "$shots"
python3 -B tests/continuous-file.py
RACES=1 python3 -B tests/continuous.py
CRASH=1 MOVIE=1 REPORT=evidence/continuous-recovery.json python3 -B tests/continuous.py
LIVE=1 REPORT=evidence/continuous-live.json python3 -B tests/continuous.py
