#!/bin/sh
set -eu
cd "$(dirname "$0")"
node --version
node tools/check.mjs ./*.mleko examples/*.mleko
node --test --test-isolation=none tests/*.test.mjs tests/stage/*.test.mjs tests/weave/*.test.mjs
node tools/check-blends.cjs
node tools/check-clock.cjs
node tools/check-motion.cjs
node tools/check-momentum.cjs
node tools/check-dynamics.cjs
node tools/check-evolve.mjs
node tests/parity.mjs
