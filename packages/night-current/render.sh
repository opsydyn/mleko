#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p dist/stems
python3 score.py
${CXX:-c++} -std=c++17 -O3 -ffp-contract=off -Wall -Wextra render.cpp -o dist/render
dist/render
sh master.sh
${CXX:-c++} -std=c++17 -O3 verify.cpp -o dist/verify
dist/verify dist/Premaster.wav dist/stems/*.wav
python3 check.py
