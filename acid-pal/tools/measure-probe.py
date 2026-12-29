#!/usr/bin/env python3
"""Compare a single probe bar, already aligned to the sequencer downbeat."""
import argparse
import math
import wave
from pathlib import Path


def read_bar(path, start):
    with wave.open(str(path), "rb") as wav:
        size = wav.getsampwidth()
        rate = wav.getframerate()
        if size not in (2, 3, 4) or wav.getnchannels() != 1:
            raise ValueError("Use mono signed 16, 24 or 32-bit PCM.")
        if start < 0 or wav.getnframes() < start + 2 * rate:
            raise ValueError("Need two seconds from the downbeat at 120 BPM.")
        wav.setpos(start)
        raw = wav.readframes(2 * rate)
    scale = 2 ** (size * 8 - 1)
    samples = [int.from_bytes(raw[i:i+size], "little", signed=True) / scale
               for i in range(0, len(raw), size)]
    if any(abs(x) >= (scale - 1) / scale for x in samples):
        raise ValueError("At least one full-scale sample. Check the input gain.")
    return samples, rate


def report(path, start):
    x, rate = read_bar(path, start)

    def power(step, begin, end):
        def frame(ms):
            return round(rate * ((step - 1) * 0.125 + ms * 0.001))
        samples = x[frame(begin):frame(end)]
        return sum(s*s for s in samples) / len(samples)

    reference = power(1, 10, 60)
    if not reference:
        raise ValueError("No signal on the ordinary first note.")

    def level(step, begin, end):
        ratio = power(step, begin, end) / reference
        return f"{10 * math.log10(ratio):+.2f}" if ratio else "silence"

    print(path.name, "dB relative to step 1 body")
    print("step    0–20 ms    10–60 ms   80–100 ms")
    for step in (1, 5, 9, 10, 11):
        print(f"{step:4}  {level(step, 0, 20):>9}  {level(step, 10, 60):>10}  {level(step, 80, 100):>10}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    parser.add_argument("--start", type=int, default=0, help="downbeat offset in samples")
    args = parser.parse_args()
    for file in args.files:
        report(file, args.start)
