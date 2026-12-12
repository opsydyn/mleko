#!/bin/sh
set -eu
cd "$(dirname "$0")/dist"
ffmpeg -v error -y -i Premaster.wav -af 'highpass=f=26,highshelf=f=5500:g=1.5,volume=12dB,aresample=192000,alimiter=limit=0.825:attack=4:release=75:level=false:latency=true,aresample=48000,apad=whole_len=17280000,atrim=end_sample=17280000' -c:a pcm_s24le -bitexact 'Night Current.wav'
ffmpeg -v error -y -i 'Night Current.wav' -codec:a libmp3lame -b:a 320k -bitexact 'Night Current.mp3'
ffmpeg -hide_banner -nostats -i 'Night Current.wav' -af ebur128=peak=true -f null - 2>&1 | sed -n "/Integrated loudness:/,/Peak:/p" > loudness.txt
cat loudness.txt
