#!/bin/sh
set -eu
cd "$(dirname "$0")/dist"
ffmpeg -v error -y -i Premaster.wav -af 'highpass=f=24,highshelf=f=5500:g=0.6,volume=8dB,aresample=192000,alimiter=limit=0.825:attack=4:release=75:level=false:latency=true,aresample=48000,apad=whole_len=20160000,atrim=end_sample=20160000' -c:a pcm_s24le -bitexact 'Afterglow.wav'
ffmpeg -v error -y -i 'Afterglow.wav' -codec:a libmp3lame -b:a 320k -bitexact 'Afterglow.mp3'
ffmpeg -hide_banner -nostats -i 'Afterglow.wav' -af ebur128=peak=true -f null - 2>&1 | sed -n "/Integrated loudness:/,/Peak:/p" > loudness.txt
cat loudness.txt
