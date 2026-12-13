#!/bin/sh
# Generates the music the test Navidrome serves: two tones, tagged as one album by one
# artist, and a plain blue square as its cover, so nothing here is anyone's work. The files are rebuilt when missing and
# are not committed.
set -eu
cd "$(dirname "$0")"
album="music/Fixture Artist/Fixture Album"
mkdir -p "$album"
tone() {
  [ -f "$album/$1" ] && return
  ffmpeg -hide_banner -loglevel error -f lavfi -i "sine=frequency=$2:duration=$3:sample_rate=44100" \
    -ac 2 -map_metadata -1 -fflags +bitexact -flags:a +bitexact \
    -metadata artist="Fixture Artist" -metadata album_artist="Fixture Artist" \
    -metadata album="Fixture Album" -metadata title="$4" -metadata track="$5" -metadata date=2026 \
    $6 "$album/$1"
}
[ -f "$album/cover.jpg" ] ||
  ffmpeg -hide_banner -loglevel error -f lavfi -i "color=c=0x2a6f97:s=600x600:d=1" \
    -frames:v 1 -fflags +bitexact -flags +bitexact "$album/cover.jpg"
tone "01 - Tone 440.flac" 440 5 "Tone 440" 1 "-c:a flac"
tone "02 - Tone 880.mp3" 880 5 "Tone 880" 2 "-c:a libmp3lame -b:a 128k"
