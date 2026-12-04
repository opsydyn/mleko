"""Read native comparison results from the 14-float warp mesh at frame 30."""
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

reference, preset, assets = map(Path, sys.argv[1:])
for equations, expected in [
    ("sx=below(t,0.01);sy=above(t,100);dx=if(below(t,0.01),0.01,t);dy=if(above(t,100),100,t);",
     (1.0, 0.0, struct.unpack("f", struct.pack("f", 0.01))[0], float("nan"))),
    ("sx=below(0.01,t);sy=above(100,t);dx=below(t,t);dy=above(t,t);", (1.0, 0.0, 1.0, 0.0)),
]:
    with tempfile.TemporaryDirectory() as temp:
        directory = Path(temp)
        instrumented = directory / "probe.milk"
        instrumented.write_bytes(preset.read_bytes() + b"\nper_pixel_8=t=pow(-1,0.5);" + equations.encode() + b"\n")
        subprocess.run([reference.resolve(), instrumented, directory], check=True,
                       env=dict(os.environ, ORB_FRAME="30", WIDMO_ORB_DRAWS=temp, WIDMO_WARP_CONTROL="1",
                                WIDMO_TRACE=str(directory / "signals"), WIDMO_TEXTURE_DIR=str(assets.resolve())))
        vertices = list(struct.iter_unpack("<14f", (directory / "mesh.f32").read_bytes()))
        assert len(vertices) == 825
        for vertex in vertices:
            actual = tuple(vertex[i] for i in (12, 13, 10, 11))
            assert all(a == b or (a != a and b != b) for a, b in zip(actual, expected)), actual
        print(equations, actual)
