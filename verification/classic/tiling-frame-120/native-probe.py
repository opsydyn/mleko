"""Extend the frame-39 native draw capture to the entire two-second replay."""
from pathlib import Path
import sys

directory = Path(sys.argv[1]) / "src/libprojectM/MilkdropPreset"
for path, before, after, expected in (
    (directory / "MilkdropPreset.cpp", "frame > 39", "frame > 120", 1),
    (directory / "MilkdropPreset.cpp", "frame <= 39", "frame <= 120", 2),
    (directory / "MilkdropPreset.cpp", "frame == 39 &&", "frame == 120 &&", 1),
    (directory / "CustomShape.cpp", "frame <= 39", "frame <= 120", 1),
):
    source = path.read_text()
    if source.count(before) != expected:
        raise ValueError(f"Unexpected frame guard {before!r} in {path.name}")
    path.write_text(source.replace(before, after))
