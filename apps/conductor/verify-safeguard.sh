#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
node tools/check.mjs Live.mleko
node tools/pack-carbon.mjs --live-only
node --test --test-isolation=none tests/safeguard-*.test.mjs tests/live-*.test.mjs tests/cinema-*.test.mjs tests/duplex-*.test.mjs tests/take-*.test.mjs
python3 -B tests/safeguard-playback.py > evidence/safeguard-playback.json
python3 -B tests/safeguard-movie-cache.py
python3 -B tests/safeguard-motion.py > evidence/safeguard-motion.json
python3 -B tests/safeguard-recovery.py
python3 -B tests/safeguard-restart.py
python3 -B tests/safeguard-quota.py
python3 -B tests/conductor-live-recovery.py
python3 -B tests/conductor-live.py --loop --seconds "${SECONDS_LIVE:-60}" --report evidence/safeguard-loop.json
