#!/bin/sh
# Complete offline acceptance gate. Stop on the first failure. Keep earlier
# distribution copies separate from the outputs of this run.
set -eu
cd "$(dirname "$0")"
mkdir -p evidence
export PYTHONOPTIMIZE=0
echo 'Building the player and testing the compiler'
if ! BLOOD_NO_VERDICT_CACHE=1 ./build.sh >evidence/conductor-build.log 2>&1; then
  tail -n 75 evidence/conductor-build.log
  exit 1
fi
grep -E 'ok listed|^ℹ (pass|fail)|Parity passed' evidence/conductor-build.log
node tests/conductor-laps.mjs
echo 'Checking the source editor, mobile layout, gain curves and slow startup'
./verify-conductor.sh --soak
echo 'Checking local files, final stereo output and recovery from interruptions'
python3 -B tests/conductor-files.py
python3 -B tests/conductor-mix.py
python3 -B tests/conductor-recovery.py
echo 'Measuring real-time scheduling with both recordings looping'
python3 -B tests/conductor-endurance.py --leader A --seconds "${LEAD_A_SECONDS:-90}"
python3 -B tests/conductor-endurance.py --leader B --seconds "${LEAD_B_SECONDS:-90}"
python3 -B tools/panel-review.py
python3 -B tools/studio-guide.py
python3 -B tests/studio-guide.py
python3 -B tools/endurance-report.py
python3 -B tests/endurance-report.py
echo 'Passed. Open evidence/Endurance.html for the results.'
