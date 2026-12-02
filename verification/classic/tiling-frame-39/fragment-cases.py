"""Create the single-texel, vertex and arithmetic controls for causal.spec.js."""
import json
from pathlib import Path
import struct
import sys

observations = json.loads(Path(__file__).with_name("fragment-observations.json").read_text())
out = Path(sys.argv[1])
# Optional directory from the native capture-vertices.py script for the full-grid controls.
vertices = Path(sys.argv[2]) if len(sys.argv) > 2 else None
cases = []

for frame_text, obs in observations["onsets"].items():
    frame = int(frame_text)
    x, y = obs["xy"]
    actual = obs["native"]
    source = {"feedback": "feedback", "prior1": "prior1"}
    triangle = [[r["grid"][1] * 33 + r["grid"][0], *r["nativeUv"]] for r in obs["nativeTriangle"]]
    choices = {"tri": triangle}
    if vertices:
        directory = vertices / "mesh" if (vertices / "mesh").is_dir() else vertices
        raw = (directory / f"{frame}-triangle-output.f32").read_bytes()
        uv = {}
        for clip_x, clip_y, _, _, u, v, _, _ in struct.iter_unpack("<8f", raw):
            i = round((clip_x + 1) * 16) + 33 * round((1 - clip_y) * 12)
            if i in uv and uv[i] != [u, v]:
                raise ValueError(f"Shared corner differs at frame {frame}, index {i}")
            uv[i] = [u, v]
        if set(uv) != set(range(825)):
            raise ValueError(f"Incomplete grid at frame {frame}")
        choices["grid"] = [[k, *v] for k, v in sorted(uv.items())]
    for label, rows in choices.items():
        for lane in ("xy", "x", "y"):
            selected = [[i, u if "x" in lane else None, v if "y" in lane else None] for i, u, v in rows]
            cases.append(dict(id=f"{label}-{lane}-{frame}", frame=frame, input=source,
                              outputs=["warp"], vertices={frame_text: selected}))
    controls = ["normal", "mesh", "meshX", "meshY", "sample", "sampleX", "sampleY", "fma", "separate", "order"]
    for mode, label in enumerate(controls):
        for debug in range(7 if label in {"normal", "mesh", "fma", "separate"} else 1):
            parameters = [frame, x, y, mode, debug, 0, *actual["mesh"], *actual["sample"], 0, 1]
            key = f"{label}-{frame}" + (f"-debug{debug}" if debug else "")
            cases.append(dict(id=key, frame=frame, fg=parameters, debug=debug,
                              input=source, outputs=["warp"]))
            if not debug:
                cases.append(dict(id=key + "-natural", frame=39, fg=parameters, input={}))
for pos, label in enumerate(("fma", "separate", "order"), start=7):
    cases.append(dict(id=label + "-everywhere", frame=39, input={},
                      fg=[0, -1, 0, pos, 0, 0, 0, 0, 0, 0, 0, 1]))
out.write_text(json.dumps(cases, separators=(",", ":")) + "\n")
