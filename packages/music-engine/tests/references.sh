#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d "${TMPDIR:-/tmp}/mleko-reference.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
bun pm pack --destination "$work"
tar -xzf "$work"/*.tgz -C "$work"
export MLEKO_ENGINE="$work/package"

verify() (
    name=$1
    mkdir "$work/$name"
    cd "../$name"
    cp ./*.cpp ./*.sh ./*.py reference.sha256 "$work/$name/"
    if test -f presets.tsv; then cp presets.tsv "$work/$name/"; fi
    cd "$work/$name"
    sh render.sh
    cd dist
    shasum -a 256 -c ../reference.sha256
)
verify night-current
verify afterglow
