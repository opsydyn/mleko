#!/usr/bin/env python3
"""Make the four dry 24-bit masters and blind reels from one score."""
import argparse
import json
from pathlib import Path
import secrets
import subprocess
import wave

from pressure_ab import RATE, check_wav, match

ROOT = Path(__file__).resolve().parents[1]
SCORE = ROOT / "compositions/ap-001/pressure-evolution.json"
FRAMES = RATE * 60


def render(binary, folder, first):
    folder.mkdir(parents=True, exist_ok=False)
    raw = folder / "raw"
    raw.mkdir()
    voices = ["fitted", "evolution"]
    if first == "evolution":
        voices.reverse()
    report = {}
    for osc in ("saw", "square"):
        paths = []
        for name in voices:
            filename = f"{osc}-{name}.wav"
            path = folder / filename
            subprocess.run([binary, "render", "--wave", osc, "--" + name,
                            SCORE, raw / filename], check=True)
            report[filename] = match(raw / filename, path, FRAMES)
            paths.append(path)
        delta = abs(report[paths[0].name]["matched_lufs"] - report[paths[1].name]["matched_lufs"])
        if delta > 0.04 or paths[0].read_bytes() == paths[1].read_bytes():
            raise ValueError("Check voice and matching")
        reel = folder / f"Pressure-Evolution-{osc.title()}-Blind.wav"
        with wave.open(str(reel), "wb") as out:
            out.setparams((1, 3, RATE, 0, "NONE", "not compressed"))
            for path in paths:
                with wave.open(str(path), "rb") as part:
                    out.writeframes(part.readframes(FRAMES))
        check_wav(reel, 2 * FRAMES)
    (folder / "levels.json").write_text(json.dumps(report, indent=2, sort_keys=True) + "\n")
    (folder / "Reveal.txt").write_text(
        "Pressure Evolution    /    WAV answer key\n\n"
        f"First minute     {voices[0].title()}\nSecond minute    {voices[1].title()}\n\n"
        "Both reels use the same order. Fitted is the previous calibration.\n"
        "Evolution is the new voice. The HTML player randomizes X and Y\n"
        "independently. Use Reveal in the player to identify your choice.\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--binary", type=Path, default=ROOT / "target/release/acid-pal")
    parser.add_argument("--first", choices=("fitted", "evolution"),
                        help="Override random order when reproducing an earlier WAV reel")
    args = parser.parse_args()
    render(args.binary.resolve(), args.destination, args.first or secrets.choice(("fitted", "evolution")))
