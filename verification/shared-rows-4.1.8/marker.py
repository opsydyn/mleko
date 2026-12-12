"""Instrument only an external copy of Flower and the retained pulse runner."""
import hashlib
import json
from pathlib import Path
import sys

here = Path(__file__).resolve().parent
pack = Path(sys.argv[1])
row = json.loads((here.parent / "music-4.1.8/measurements.json").read_text())["manifest"]["cases"][8]
source = (pack / row["name"]).read_bytes()
assert hashlib.sha256(source).hexdigest() == row["sha256"]
assert b'q32' not in source.lower() and source.count(b'comp_27=\x60}') == 1
preset = source.replace(b'comp_27=\x60}', b"""comp_27=`float mark=step(abs(uv.x-0.5),0.01)*step(abs(uv.y-0.5),0.01);
comp_28=`ret=lerp(ret,float3(q32,0,0),mark);
comp_29=`}
per_frame_19=q32=above(bass,2);""")
(here / "marker.milk").write_bytes(preset)
# Keep the earlier graph observer, readback and resource monitoring.
original = (here.parent / "1080p-4.1.8/prepare.py").read_text()
scope = {"__file__":str(here/"marker.py")}
exec(original.split("(dst/'run.generated.mjs')")[0], scope)
runner = scope["s"]
assert runner.count("armed = args[2][0]") == 1
runner = runner.replace("../audio-sync/long-preset.milk","./marker.milk").replace("armed = args[2][0]", "armed = args[2][31]")
(here/"marker.mjs").write_text(runner)
