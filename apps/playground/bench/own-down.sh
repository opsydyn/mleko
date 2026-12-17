#!/bin/sh
# Stops the server ./own-up.sh started. Its tracks stay on its stage for the next run.
set -eu
own="$(cd "$(dirname "$0")" && pwd)/.own"
[ -f "$own/pid" ] || { echo "No benchmark server was started"; exit 0; }
kill -- "-$(cat "$own/pid")" 2>/dev/null || kill "$(cat "$own/pid")" 2>/dev/null || true
rm -f "$own/pid" "$own/address"
echo "Stopped the benchmark's server"
