#!/bin/sh
set -eu
cd "$(dirname "$0")"
reference="${1:-.}/dist/Carbon-Take.html"
node tools/check.mjs Stage.mleko StageRelay.mleko
node --test tests/carbon-project.test.mjs tests/carbon-stage-*.test.mjs
python3 -B tests/conductor-stage-player.py
python3 -B tests/conductor-stage-visuals.py
python3 -B tests/conductor-mix.py --stage --reference "$reference"
