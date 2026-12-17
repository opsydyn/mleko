#!/bin/sh
# Starts one of Mleko's own servers for the benchmark, on this machine, on a stage of its
# own (`bench`), and imports the benchmark's two tracks into it. Its owner key is made here,
# for the benchmark only, and kept in .own/, which git ignores with the rest of what it
# writes there. Stop the server with ./own-down.sh.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../../.." && pwd)"
own="$here/.own"
cd "$here"
./tracks.sh
mkdir -p "$own"
[ -f "$own/env" ] || (umask 077 && printf 'MLEKO_OWNER_KEY=%s\n' "$(openssl rand -hex 32)" > "$own/env")
if [ -f "$own/pid" ] && kill -0 "$(cat "$own/pid")" 2>/dev/null; then
  echo "The benchmark's server is already running at $(cat "$own/address")"
  exit 0
fi
: > "$own/log"
# Job control puts it in a process group of its own, so ./own-down.sh stops workerd with it.
set -m
(cd "$root/infra/server" && exec bunx alchemy dev --stage bench --env-file "$own/env" --no-input) \
  > "$own/log" 2>&1 &
echo $! > "$own/pid"
set +m
tries=0
until grep -q "ready at http" "$own/log"; do
  tries=$((tries + 1))
  [ "$tries" -lt 120 ] || { echo "The server was not ready within 120 s; see $own/log" >&2; exit 1; }
  sleep 1
done
grep -o "ready at http://[^ ]*" "$own/log" | head -1 | sed 's/^ready at //' > "$own/address"
# The key goes to the importer through its environment, never its command line.
MLEKO_OWNER_KEY="$(sed -n 's/^MLEKO_OWNER_KEY=//p' "$own/env")" \
  bun "$root/packages/import/src/cli.ts" "$here/music" "$(cat "$own/address")" --go
echo "The benchmark's server is at $(cat "$own/address")"
