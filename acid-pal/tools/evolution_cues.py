#!/usr/bin/env python3
"""Make a 20-second blind comparison from the two finished Evolution reels."""
import argparse
from pathlib import Path
import wave

BAR = 80000
PASS = 36 * BAR
FADE = 144
CUES = (("Saw", 9), ("Saw", 17), ("Square", 23))


def clip(reader, frame):
    reader.setpos(frame)
    pcm = bytearray(reader.readframes(2 * BAR))
    if len(pcm) != 2 * BAR * 3:
        raise ValueError("Short excerpt")
    # Preserve the master gains. Only fade the two cut edges for 3 ms.
    for i in range(FADE):
        for j in (3 * i, len(pcm) - 3 * i - 3):
            sample = int.from_bytes(pcm[j:j + 3], "little", signed=True)
            level = round(sample * i / (FADE - 1))
            pcm[j:j + 3] = level.to_bytes(3, "little", signed=True)
    return pcm


def compare(folder):
    pieces = []
    for wave_name, bar in CUES:
        reel = folder / f"Pressure-Evolution-{wave_name}-Blind.wav"
        with wave.open(str(reel), "rb") as track:
            if track.getparams()[:4] != (1, 3, 48000, 2 * PASS):
                raise ValueError("Expected a complete Evolution reel")
            for start in (0, PASS):
                pieces.append(clip(track, start + (bar - 1) * BAR))
    with (folder / "Pressure-Evolution-Quick-Blind.wav").open("xb") as file:
        with wave.open(file, "wb") as out:
            out.setparams((1, 3, 48000, 0, "NONE", "not compressed"))
            for data in pieces:
                out.writeframes(data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    compare(parser.parse_args().folder)
