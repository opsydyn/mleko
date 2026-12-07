#!/bin/sh
# Starts the test Navidrome if it is not up, then runs this package's tests against it.
set -eu
cd "$(dirname "$0")"
./up.sh
cd ../../..
OPENSUBSONIC_NAVIDROME_URL=http://127.0.0.1:4533 \
  vitest run --config apps/playground/vitest.config.ts packages/opensubsonic-effect/
