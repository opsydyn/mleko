#!/usr/bin/env bash
# From a Mac with Xcode command line tools, Rust, Node and the local Effect Knobs package.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $# -gt 1 || ( $# -eq 1 && $1 != --open ) ]]; then
    echo "Usage: bash tools/build-studio.sh [--open]" >&2
    exit 2
fi
if [[ $(uname -s) != Darwin ]]; then
    echo "This bundle build uses the macOS SDK and codesign. See docs/phase-3-studio.md." >&2
    exit 1
fi

export MACOSX_DEPLOYMENT_TARGET=13.0
export CARGO_TARGET_DIR="$PWD/target"
mkdir -p "$CARGO_TARGET_DIR/studio"
build=$(mktemp -d "$CARGO_TARGET_DIR/studio/build.XXXXXXXX")
app="$build/ACID PAL.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp macos/Info.plist "$app/Contents/Info.plist"
plutil -lint "$app/Contents/Info.plist"
if [[ ! -x player/node_modules/.bin/tsc ]]; then
    npm --prefix player ci
fi
npm --prefix player/native ci --ignore-scripts
ACID_PAL_DIST="$app/Contents/Resources" npm --prefix player run studio
if [[ ! -d $(rustc --print target-libdir --target wasm32-unknown-unknown) ]]; then
    rustup target add wasm32-unknown-unknown
fi
ACID_PAL_MAC=1 ACID_PAL_DIST="$build/chain" npm --prefix player run chain
cp "$build/chain/ACID-PAL-Chain.html" "$app/Contents/Resources/"
cargo build --locked --release --features studio,arrangement --bin acid-pal-studio
install -m 755 target/release/acid-pal-studio "$app/Contents/MacOS/"
codesign --force --sign - --timestamp=none "$app"
codesign --verify --strict --verbose=2 "$app"
"$app/Contents/MacOS/acid-pal-studio" --check-dials
"$app/Contents/MacOS/acid-pal-studio" --self-check
"$app/Contents/MacOS/acid-pal-studio" --check-chain
printf 'Built and checked %s\n' "$app"
if [[ ${1:-} == --open ]]; then
    open "$app"
fi
