"""Build identical-position native and WebGPU fixtures for the nine recorded failures."""
import json
from pathlib import Path
import struct
import sys

root = Path(sys.argv[1])
prior = Path(__file__).resolve().parents[1] / "outline-axis-transitions"
cases = json.loads((prior / "scores.json").read_text())["counterexamples"]
forward = [case["vertices"] for case in cases]
reverse = [v[2:] + v[:2] for v in forward]

def tile(x, y):
    return int((1+x)*320)//32, int((1-y)*200)//32

assert len({tile(*v[:2]) for v in forward}) == len(cases) == 9
assert all(tile(*v[:2]) == tile(*v[2:]) for v in forward)
sheets = [{"split": name, "rows": rows} for name, rows in
          [("forward", forward), ("reverse", reverse), ("reverse-repeat", reverse), ("forward-repeat", forward)]]
root.mkdir(parents=True, exist_ok=True)
(root / "fixtures.json").write_text(json.dumps(sheets))
with (root / "vertices.bin").open("wb") as out:
    for sheet in sheets:
        out.write(struct.pack("<I", len(cases)))
        for row in sheet["rows"]:
            out.write(struct.pack("<4f", *row))
