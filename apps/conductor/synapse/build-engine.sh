#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cp engine/*.blood synapse/synapse.blood synapse/discern/probes.blood synapse/spectrum/*.blood "$stage/"
out="$PWD/synapse/synapse.wasm"
(cd "$stage" && blood build mleko --target wasm32-unknown --emit cdylib -o "$stage/synapse.wasm")
cp "$stage/synapse.wasm" "$out"
