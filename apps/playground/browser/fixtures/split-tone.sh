#!/bin/sh
# Makes split-tone-{first,second}.{mp3,flac}: one 440 Hz stereo tone at 44.1 kHz, cut in two
# at sample 44 137, which is on no MP3 frame's edge (1152 samples), for the check that a
# track cut in two plays on without a click (split-join.spec.ts). Needs ffmpeg with LAME.
set -eu
cd "$(dirname "$0")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
ffmpeg -v error -f lavfi -i "sine=frequency=440:sample_rate=44100:duration=2" \
  -af "volume=6" -ac 2 -c:a pcm_s16le "$work/whole.wav"
ffmpeg -v error -i "$work/whole.wav" -af "atrim=end_sample=44137" "$work/first.wav"
ffmpeg -v error -i "$work/whole.wav" -af "atrim=start_sample=44137,asetpts=N/SR/TB" "$work/second.wav"
for half in first second; do
  ffmpeg -v error -y -i "$work/$half.wav" -c:a libmp3lame -b:a 192k "split-tone-$half.mp3"
  ffmpeg -v error -y -i "$work/$half.wav" -c:a flac "split-tone-$half.flac"
done
