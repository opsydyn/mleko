"""Capture primary sampling UV through the original's unused RG32F motion-vector output."""
import os
from pathlib import Path
import subprocess
import sys

reference, preset, plain, out = map(Path, sys.argv[1:])
out.mkdir()
source = preset.read_bytes()
marker = b"ret -= 0.005;"
if source.count(marker) != 1:
    raise ValueError("Unexpected warp body")
shader = out / "primary.milk"
shader.write_bytes(source.replace(marker, marker + b" _mv_tex_coords.xy = uv-lum(ret1.yx)*.4*(sin(h1));"))
env = {**os.environ, "WIDMO_ALL_FRAMES": "1", "WIDMO_UV_TRACE": str(out), "WIDMO_TRACE": str(out / "signals.f32")}
with (out / "run.log").open("w") as log:
    subprocess.run([reference, shader, out], env=env, stdout=log, stderr=log, check=True)
for frame in range(1, 121):
    if (out / f"{frame}.rg32f").stat().st_size != 8 * 640 * 400:
        raise ValueError(f"Incomplete UV readback at frame {frame}")
    if (out / f"{frame}.ppm").read_bytes() != (plain / f"{frame}.ppm").read_bytes():
        raise ValueError(f"Instrumented pixels changed at frame {frame}")
