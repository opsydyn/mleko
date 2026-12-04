"""Verify ABBA repeatability and classify the forced axes for both traversal orders."""
import hashlib
import json
from pathlib import Path
import sys

root = Path(sys.argv[1])
prior = Path(__file__).resolve().parents[1] / "outline-axis-transitions"
cases = json.loads((prior / "scores.json").read_text())["counterexamples"]
observations = json.loads((root / "rows.json").read_text())
sheets = [(root / "native" / f"sheet-{i}.rgba").read_bytes() for i in range(4)]
assert len(observations) == 4*len(cases)
assert all(len(b) == 640*400*4 for b in sheets)
assert sheets[0] == sheets[3] and sheets[1] == sheets[2]
results = []
for i, case in enumerate(cases):
    forward, reverse, reverse_repeat, forward_repeat = observations[i::len(cases)]
    assert forward["v"] == case["vertices"]
    assert reverse["v"] == forward["v"][2:] + forward["v"][:2]
    x = int((1 + forward["v"][0])*320)//32*32
    y = int((1 - forward["v"][1])*200)//32*32
    assert y//32 * 20 + x//32 == case["tile"]
    tiles = [b''.join(b[4*((y+j)*640+x):4*((y+j)*640+x+32)] for j in range(32)) for b in sheets[:2]]
    # Compare the new forward capture with the original full atlas if supplied.
    if len(sys.argv) == 3:
        raw = (Path(sys.argv[2]) / ("sheet-%d.rgba" % case["sheet"])).read_bytes()
        assert tiles[0] == b''.join(raw[4*((y+j)*640+x):4*((y+j)*640+x+32)] for j in range(32))
    directions = []
    for row, repeat in [(forward,forward_repeat), (reverse,reverse_repeat)]:
        for k in ["horizontal","vertical","candidate","production","revised","staged"]:
            assert row[k] == repeat[k]
        compatible = [k for k in ["horizontal","vertical"] if row[k][0] == 0]
        assert len(compatible) == 1
        directions.append(dict(observed=compatible[0], horizontal=row["horizontal"], vertical=row["vertical"], staged=row["staged"]))
    assert forward["staged"][2] == case["observedPeak"]
    assert forward[directions[0]["observed"]][2] == case["alternativePeak"]
    results.append(dict(sheet=case['sheet'],tile=case['tile'],vertexOrder=forward["v"],
                        prediction=case['predicted'],forward=directions[0],reverse=directions[1],
                        nativeChangedBytes=sum(a!=b for a,b in zip(*tiles)),
                        nativeRGBA=[hashlib.sha256(t).hexdigest() for t in tiles]))
print(json.dumps(dict(nativeSheetSHA256=[hashlib.sha256(b).hexdigest() for b in sheets], pairs=results), indent=2))
