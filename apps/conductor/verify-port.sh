#!/bin/sh
set -eu
cd "$(dirname "$0")"
reference="${1:-.}/dist/Carbon-Stage.html"
node tools/check.mjs Port.mleko
node --test --test-isolation=none tests/carbon-control.test.mjs tests/carbon-port-*.test.mjs
node tests/port-osc.test.mjs --loopback
python3 -B tests/conductor-port-midi.py
python3 -B tests/conductor-port-audio.py
python3 -B tests/conductor-port-osc.py
python3 -B tests/conductor-mix.py --port --reference "$reference"
