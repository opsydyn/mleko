#!/bin/bash
# Build the second comparator in isolation. Pass its path to verification/native/corpus.ts.
set -euo pipefail
native=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
archive="$work/libprojectM-4.1.8.tar.gz"
if [ -n "${PROJECTM_418_ARCHIVE:-}" ]; then
    cp "$PROJECTM_418_ARCHIVE" "$archive"
else
    curl -fsSL https://github.com/projectM-visualizer/projectm/releases/download/v4.1.8/libprojectM-4.1.8.tar.gz -o "$archive"
fi

# Upstream release tarball includes the pinned projectM-eval and GLM sources.
cd "$work"
echo "f72135e8b8e5fd807f908537255b41ac7ba4830309265e830cb756535487239e  libprojectM-4.1.8.tar.gz" | shasum -a 256 -c -
tar -xzf libprojectM-4.1.8.tar.gz
python3 "$native/instrument.py" libprojectM-4.1.8
cmake -S libprojectM-4.1.8 -B build -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_INSTALL_PREFIX="$PWD/lib" -DCMAKE_POLICY_VERSION_MINIMUM=3.5 \
    -DENABLE_SYSTEM_PROJECTM_EVAL=OFF -DENABLE_SYSTEM_GLM=OFF -DENABLE_PLAYLIST=OFF
cmake --build build --target install -j6
clang++ -std=c++17 -Wno-deprecated-declarations -framework AppKit -framework OpenGL \
    -I"$PWD/lib/include" -L"$PWD/lib/lib" -Wl,-rpath,"$PWD/lib/lib" \
    "$native/reference.mm" -lprojectM-4 -o reference
echo "Reference executable: $PWD/reference"
