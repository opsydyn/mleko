"""Capture native mesh inputs, vertex outputs, sampling UV and pre-store red through the auxiliary MRT."""

import os
from pathlib import Path
import subprocess
import sys


if __name__ == "__main__":
    exe, preset, native, output = map(Path, sys.argv[1:])
    source = preset.read_bytes()
    marker = b"ret -= 0.005;"
    if source.count(marker) != 1:
        raise ValueError("Unexpected preset source")
    # The preset never draws motion vectors. Its auxiliary color attachment is
    # independent of the primary RGBA image that feeds the following frame.
    expressions = {
        "mesh": None,
        "sample": "uv-lum(ret1.yx)*.4*(sin(h1))",
        "colors": "float2(crisp.r,ret.r)",
    }
    for case, expression in expressions.items():
        dest = output / case
        dest.mkdir(parents=True, exist_ok=False)
        instrumented = dest / "instrumented.milk"
        program = source if expression is None else source.replace(
            marker, marker + b" _mv_tex_coords.xy = " + expression.encode() + b";"
        )
        instrumented.write_bytes(program)
        env = {
            **os.environ,
            "MLEKO_UV_TRACE": str(dest),
            "MLEKO_TRACE": str(dest / "signals.f32"),
        }
        if case == "mesh":
            env.update(MLEKO_VERTEX_OUTPUTS=str(dest), MLEKO_MESH_INPUTS=str(dest))
        with (dest / "run.log").open("w") as log:
            subprocess.run([exe, instrumented, dest], env=env, stdout=log, stderr=log, check=True)
        for frame in (1, 30, 60, 90, 120):
            filename = f"{frame}.ppm"
            if (dest / filename).read_bytes() != (native / filename).read_bytes():
                raise ValueError(f"{case} changed native color output at {frame}")
