"""Reproduce the scripted studio capture and the matched, offline audition."""
import argparse
import json
from pathlib import Path
import subprocess
import wave as pcm

from pressure_ab import match

ROOT = Path(__file__).resolve().parents[1]
SCORE = ROOT / "compositions/ap-001/pressure-evolution.json"


def build(folder, binaries):
    folder.mkdir(parents=True, exist_ok=False)
    raw = folder / "raw"
    raw.mkdir()
    report = {}
    moves = None
    expected = json.loads(SCORE.read_text())
    # Rust writes every optional step field explicitly in its score snapshots.
    for pattern in expected["patterns"]:
        for step in pattern["steps"]:
            if isinstance(step, dict):
                step["note"] = {"gate": 7, "accent": False, "slide": False, **step["note"]}
    for wave in ("saw", "square"):
        path = folder / f"Pressure-01-{wave}.take.json"
        options = ["--square"] if wave == "square" else []
        subprocess.run([binaries / "examples/pressure_take", path, *options], check=True)
        doc = json.loads(path.read_text())
        assert doc["score"] == expected
        assert doc["wave"] == wave and doc["stop_frame"] is None
        assert doc["rate"] == 48000 and {m["index"] for m in doc["moves"]} == set(range(5))
        if moves is not None:
            assert moves == doc["moves"]
        moves = doc["moves"]
        original = raw / f"{wave}-score.wav"
        recorded = raw / f"{wave}-take.wav"
        subprocess.run([binaries / "acid-pal", "render", "--evolution", "--wave", wave,
                        SCORE, original], check=True)
        subprocess.run([binaries / "acid-pal-studio", "--render-take", path, recorded], check=True)
        with pcm.open(str(original), "rb") as a, pcm.open(str(recorded), "rb") as b:
            start = moves[0]["frame"]
            assert a.readframes(start) == b.readframes(start)
            assert a.readframes(80_000) != b.readframes(80_000)
        for master in (original, recorded):
            report[master.name] = match(master, folder / master.name, 2_880_000)
        assert abs(report[original.name]["matched_lufs"] - report[recorded.name]["matched_lufs"]) <= 0.04
    (folder / "levels.json").write_text(json.dumps(report, indent=2) + "\n")
    subprocess.run(["node", "evolution.mjs", folder, "--take"], cwd=ROOT / "player", check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("--binaries", type=Path, default=ROOT / "target/release")
    args = parser.parse_args()
    build(args.out.resolve(), args.binaries.resolve())
