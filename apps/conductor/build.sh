#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p dist
# The distributed controls already include the Effect and Pleat runtime.
# A development checkout with installed dependencies rebuilds from TypeScript.
if [ -x hardware/node_modules/.bin/tsc ]; then
  (cd hardware && npm run build)
else
  (cd hardware && sha256sum --quiet -c bundle.sha256)
fi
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
