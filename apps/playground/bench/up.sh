#!/bin/sh
# Starts the benchmark's Navidrome and returns once it has scanned both tracks.
set -eu
cd "$(dirname "$0")"
./tracks.sh
docker compose up -d
# The account compose.yaml creates in the container. It exists nowhere else.
base="http://127.0.0.1:4534/rest"
auth="u=admin&p=fixture-password&v=1.16.1&c=bench&f=json"
tries=0
until curl -sf "$base/ping?$auth" | grep -q '"status":"ok"'; do
  tries=$((tries + 1))
  [ "$tries" -lt 60 ] || { echo "Navidrome did not answer within 60 s" >&2; exit 1; }
  sleep 1
done
curl -sf "$base/startScan?$auth&fullScan=true" >/dev/null
until curl -sf "$base/getScanStatus?$auth" | grep -q '"scanning":false,"count":2'; do
  tries=$((tries + 1))
  [ "$tries" -lt 60 ] || { echo "Navidrome did not finish scanning within 60 s" >&2; exit 1; }
  sleep 1
done
