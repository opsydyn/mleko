"""Validate captured layouts and recompute nearest-rank statistics from raw frames."""
import json
from pathlib import Path
import sys

root = Path(sys.argv[1])
captures = sorted(root.glob("*.json"))
assert len(captures) == 22
columns = ["prepare", "encodeSubmit", "wait", "total", "gpu", "passes"]
for path in captures:
    run = json.loads(path.read_text())
    mode = run.get("mode", "full")
    expected = 7 if path.name.startswith("0-") else {"full":145, "copies":78, "bypass":10}[mode]
    assert run["timed"] and len(run["frames"]) == 180
    assert run["stats"]["tick"] == 180 and run["adapter"] == "apple / metal-3"
    width = run["stats"]["width"]
    assert str(width) in path.name and run["stats"]["height"] == width * 9 // 16
    assert len(run["layout"]) == expected
    assert all(frame[5] == expected and frame[4] > 0 for frame in run["frames"])
    if expected != 7:
        copies = [t for t,target,read,vertices,depth in run["layout"]
                  if "target:flipped-rows" in (target,read) and read != "none" and vertices == 3]
        assert len(copies) == (0 if mode == "bypass" else 68)
    stats = {}
    for name, values in zip(columns,zip(*run["frames"][30:])):
        ordered = sorted(values)
        stats[name] = [ordered[74],ordered[142]]
    print(path.stem, json.dumps(stats))
