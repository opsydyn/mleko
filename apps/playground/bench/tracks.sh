#!/bin/sh
# Generates the tracks the latency benchmark loads: four minutes each, the length and size
# of a real song, made of pink noise, different on each side, over a 120 BPM pulse so analysis has beats to find
# and the codecs have no silence to squeeze. Nothing here is anyone's work. The files are
# rebuilt when missing and are not committed.
set -eu
cd "$(dirname "$0")"
album="music/Bench Artist/Bench Album"
mkdir -p "$album"
track() {
  [ -f "$album/$1" ] && return
  ffmpeg -hide_banner -loglevel error \
    -f lavfi -i "anoisesrc=color=pink:amplitude=0.3:sample_rate=44100:duration=240:seed=1" \
    -f lavfi -i "anoisesrc=color=pink:amplitude=0.3:sample_rate=44100:duration=240:seed=2" \
    -f lavfi -i "aevalsrc=0.6*sin(2*PI*55*t)*exp(-12*mod(t\,0.5)):s=44100:d=240" \
    -filter_complex "[0][1]amerge=inputs=2[n];[2]pan=stereo|c0=c0|c1=c0[p];[n][p]amix=inputs=2:normalize=0" \
    -map_metadata -1 -fflags +bitexact -flags:a +bitexact \
    -metadata artist="Bench Artist" -metadata album_artist="Bench Artist" \
    -metadata album="Bench Album" -metadata title="$2" -metadata track="$3" -metadata date=2026 \
    $4 "$album/$1"
}
track "01 - Bench Lossless.flac" "Bench Lossless" 1 "-c:a flac -sample_fmt s16"
track "02 - Bench Lossy.mp3" "Bench Lossy" 2 "-c:a libmp3lame -b:a 320k"
