#!/usr/bin/env python3
"""Render matched, aligned Pressure WAVs from two directories of raw takes.

Both inputs must contain Pressure-saw.wav and Pressure-square.wav, rendered
from the same score. The first directory is the reference. Requires FFmpeg.
"""
import argparse
import json
import math
from pathlib import Path
import subprocess
import tempfile
import wave

RATE = 48000
BPM = 142
TARGET = -22.0  # integrated LUFS
CEILING = -1.0  # dBTP
START_BARS = (17, 29, 37)


def downbeat(bar):
    return round((bar - 1) * 240 * RATE / BPM)


def check_wav(path, frames):
    with wave.open(str(path), "rb") as reader:
        if reader.getparams()[:4] != (1, 3, RATE, frames):
            raise ValueError(f"unexpected WAV layout or duration in {path}")


def ffmpeg(source, filters, *options):
    return subprocess.check_output([
        "ffmpeg", "-nostdin", "-v", "error", "-n", "-i", str(source),
        "-af", filters, *options,
    ], text=True)


def measure(source):
    lines = ffmpeg(source, "ebur128=metadata=1:peak=true,ametadata=mode=print:file=-",
                   "-f", "null", "-")
    # The final metadata frame reports cumulative integrated loudness and peak.
    data = dict(line.split("=", 1) for line in lines.splitlines()
                if line.startswith("lavfi.r128."))
    return float(data["lavfi.r128.I"]), 20 * math.log10(float(data["lavfi.r128.true_peak"]))


def match(source, dest, n):
    check_wav(source, n)
    before, peak = measure(source)
    gain = TARGET - before
    if peak + gain > CEILING:
        raise ValueError(f"{source} would need limiting at {TARGET} LUFS")
    ffmpeg(source, f"volume={gain:.6f}dB:precision=double", "-c:a", "pcm_s24le", str(dest))
    check_wav(dest, n)
    after, result_peak = measure(dest)
    if abs(TARGET - after) > 0.04 or result_peak > CEILING:
        raise ValueError(f"{dest} measured {after} LUFS, {result_peak:.3f} dBTP")
    return dict(raw_lufs=before, gain_db=round(gain, 3), matched_lufs=after,
                true_peak_dbtp=round(result_peak, 2), frames=n)


def compare(raw, result, wave_name, scratch):
    report = {}
    for label, path in raw.items():
        target = result / f"Pressure-{wave_name}-{label}.wav"
        report[target.name] = match(path, target, downbeat(49))

    # Match each short pair independently, because a change in filter gain
    # across the knob travel can produce different local and overall loudness.
    reel = result / f"Pressure-{wave_name}-AB.wav"
    frames = 0
    with wave.open(str(reel), "wb") as writer:
        writer.setparams((1, 3, RATE, 0, "NONE", "not compressed"))
        for bar in START_BARS:
            start, end = downbeat(bar), downbeat(bar + 2)
            n = end - start
            trim = (f"atrim=start_sample={start}:end_sample={end},asetpts=PTS-STARTPTS,"
                    f"afade=t=in:ss=0:ns=144,afade=t=out:ss={n-145}:ns=144")
            for label, path in raw.items():
                name = f"{wave_name}-{bar}-{label}"
                cut = scratch / f"{name}.wav"
                target = scratch / f"{name}-matched.wav"
                ffmpeg(path, trim, "-c:a", "pcm_s24le", str(cut))
                report[name] = dict(start_frame=frames, **match(cut, target, n))
                with wave.open(str(target), "rb") as clip:
                    writer.writeframesraw(clip.readframes(n))
                frames += n
    check_wav(reel, frames)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("previous", type=Path)
    parser.add_argument("revised", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    args.destination.mkdir(parents=True, exist_ok=False)
    report = {}
    with tempfile.TemporaryDirectory() as tmp:
        for oscillator in ("saw", "square"):
            filename = f"Pressure-{oscillator}.wav"
            raw = {"A": args.previous / filename, "B": args.revised / filename}
            report.update(compare(raw, args.destination, oscillator, Path(tmp)))
    manifest = json.dumps(report, indent=2) + "\n"
    (args.destination / "levels.json").write_text(manifest)
    print(manifest, end="")


if __name__ == "__main__":
    main()
