#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p dist
(
  cd engine
  blood --version
  blood test
  blood check
  blood lint
  blood build mleko --target wasm32-unknown --emit cdylib -o ../dist/mleko.wasm
)
node tools/pack.mjs
node tools/pack-rest.mjs
node tools/pack-carbon.mjs
./test.sh
