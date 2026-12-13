"""Extend the retained six-pixel projectM readback probes to all draws through frame 39."""

from pathlib import Path
import sys


def replace_once(path, old, new):
    source = path.read_text()
    if source.count(old) != 1:
        raise ValueError(f"Unexpected probe source in {path.name}: {old}")
    path.write_text(source.replace(old, new))


directory = Path(sys.argv[1]) / "src/libprojectM/MilkdropPreset"
preset = directory / "MilkdropPreset.cpp"
replace_once(preset, "if (!dir || frame > 60)", "if (!dir || frame > 39)")
replace_once(preset, "if (frame <= 60 &&", "if (frame <= 39 &&")
replace_once(
    preset,
    'if (frame == 60 && std::getenv("MLEKO_STAGES")) {\n        auto prior',
    'if (frame >= 2 && frame <= 39 && std::getenv("MLEKO_STAGES")) {\n        auto prior',
)
replace_once(
    preset,
    'if (frame == 60 && std::getenv("MLEKO_STAGES")) {\n        auto path',
    'if (frame == 39 && std::getenv("MLEKO_STAGES")) {\n        auto path',
)
replace_once(
    directory / "CustomShape.cpp",
    "if (frame == 2 || frame==3 || frame==43 || frame==52 || frame==57 || frame==58)",
    "if (frame <= 39)",
)
