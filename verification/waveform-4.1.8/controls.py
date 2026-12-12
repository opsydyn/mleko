"""Recreate the waveform and outline controls in a new scratch directory."""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[2]
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=False)

preset = (root / "apps/playground/src/brand/mleko.milk").read_text()
variants = {
    "mleko-wave": preset.replace("_enabled=1", "_enabled=0"),
    "mleko-shapes": preset.replace("fWaveAlpha=0.950000", "fWaveAlpha=0"),
    "mleko-no-outline": preset.replace("shapecode_1_enabled=1", "shapecode_1_enabled=0"),
    "mleko-border-muted": preset.replace("border_a=0.85*(1-p)*(1-p)", "border_a=0"),
}
line = (root / "verification/fixtures/wave-projection-line.milk").read_text()
for mode in (1, 4, 5, 8):
    body = line.replace("nWaveMode=6", f"nWaveMode={mode}")
    body = body.replace("wave_x=0.68", "wave_x=0.58\nwave_y=0.62")
    if mode == 4:
        body = body.replace("bWaveDots=0", "bWaveDots=1")
    variants[f"mode-{mode}"] = body

for name, content in variants.items():
    if content in (preset, line):
        raise ValueError(f"Source no longer matches control {name}")
    (out / f"{name}.milk").write_text(content)
