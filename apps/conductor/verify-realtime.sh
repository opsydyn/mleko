#!/bin/sh
# Run from the unpacked kit, optionally passing an unpacked selector kit.
set -eu
cd "$(dirname "$0")"
ref=${1:-}
if [ -n "$ref" ]; then
  test -f "$ref/dist/Carbon-Conductor.html"
  node --expose-gc tests/conductor-memory.mjs "$ref"
  python3 -B tests/conductor-deadlines.py --baseline "$ref/dist/Carbon-Conductor.html"
  python3 -B tests/conductor-churn.py --baseline --player "$ref/dist/Carbon-Conductor.html"
fi
for suite in selector inspector modes surface startup deadlines recovery tune audio files churn rehearsal; do
  python3 -B "tests/conductor-$suite.py"
done
python3 -B tests/conductor-soak.py --cold
for lead in A B; do
  python3 -B tests/conductor-endurance.py --seconds 90 --leader "$lead" --output "evidence/conductor-run-$lead.json"
done
if [ -n "$ref" ]; then
  python3 -B tests/conductor-mix.py --reference "$ref/dist/Carbon-Conductor.html"
  python3 -B tools/realtime-report.py
  python3 -B tests/realtime-report.py
else
  python3 -B tests/conductor-mix.py
fi
