#!/bin/sh
# Writes src/generated from the vendored specification and its patches. With --check it
# writes nothing and fails if either file is not what the generator produces now.
#
# The generator's warnings (561 for the httpapi format, none for httpclient) are discarded.
# To read them, run the openapigen line below by hand.
set -eu
cd "$(dirname "$0")"
generated() {
  node_modules/.bin/openapigen --spec vendor/opensubsonic.json \
    --patch vendor/untyped-xml-errors.patch.json \
    --patch vendor/unrated-is-zero.patch.json \
    --format "$1" --name OpenSubsonic 2>/dev/null
}
for format in httpclient httpapi; do
  if [ "${1:-}" = "--check" ]; then
    generated "$format" | cmp -s - "src/generated/$format.ts" || {
      echo "src/generated/$format.ts is out of date: run 'bun run generate' in $(pwd)" >&2
      exit 1
    }
  else
    generated "$format" >"src/generated/$format.ts"
  fi
done
