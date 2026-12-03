"""Select a source frame in the existing RG32F/transform-feedback reference, or capture the full sequence."""
from pathlib import Path
import sys

directory = Path(sys.argv[1]) / "src/libprojectM/MilkdropPreset"
for path, variable in (
    (directory / "MilkdropPreset.cpp", "frame"),
    (directory / "PerPixelMesh.cpp", "frame"),
    (directory / "PerPixelMesh.cpp", "frameNumber"),
):
    old = " || ".join(f"{variable}=={number}" for number in (19, 23, 33))
    source = path.read_text()
    if source.count(old) != 1:
        raise ValueError(f"Unexpected native probe guard in {path.name}")
    new = f'!std::getenv("WIDMO_PROBE_FRAME") || {variable} == std::atoi(std::getenv("WIDMO_PROBE_FRAME"))'
    path.write_text(source.replace(old, new))
