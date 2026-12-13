"""Summarize browser interventions and assert exact final-position membership across the sweep."""
import json
import struct
import sys
from pathlib import Path

root, cases = map(Path, sys.argv[1:])
here = Path(__file__).resolve().parent
samples = json.loads((here / "warp-samples.json").read_text())

def score(group, name):
    return json.loads((root / group / (name + ".json")).read_text())["score"]

def positions(result):
    return {tuple(row[:2]) for row in result["failed"]}

def rgb(path, x, y):
    data = path.read_bytes()
    assert len(data) == 640 * 400 * 4
    offset = 4 * (640*y+x)
    return list(data[offset:offset+3])

baseline = score("sweep", "baseline")
original = positions(baseline)
by_frame = {f: original - positions(score("bytes", f"single-{f}")) for f in (50,96)}
assert len(original) == 92 and len(by_frame[50]) == 41 and len(by_frame[96]) == 51
assert by_frame[50].isdisjoint(by_frame[96]) and original == by_frame[50] | by_frame[96]
assert not positions(score("bytes", "two-red-bytes"))
assert not positions(score("corners", "combined-y-triangles"))
metrics = ["over16", "max", "mae", "different"]
families = {tuple(): set(), (50,): by_frame[50], (96,): by_frame[96], (50,96): original}
report = {
    "baselineRevision": "042712c6fcea53de3d118ab7b253429f001aba09",
    "width": 640, "height": 400, "thresholdExclusive": 16,
    "baseline": {key:baseline[key] for key in metrics},
    "outlierColumns": ["x","y","projectM.r","projectM.g","projectM.b","Mleko.r","Mleko.g","Mleko.b","originFrame"],
    "outliers": [row + [50 if tuple(row[:2]) in by_frame[50] else 96] for row in baseline["failed"]],
    "controlColumns": ["id","restoredOriginFrames",*metrics],
    "controls": {}, "sources": [],
}
for group in ["sweep","stages","bytes","floating","corners"]:
    rows = []
    for case in json.loads((cases/(group+".json")).read_text()):
        if case.get("debug"):
            continue
        name = case["id"]
        result = score(group, name)
        remaining = positions(result)
        assert remaining <= original, f"{name} introduced fresh coordinates"
        restored = original-remaining
        identity = next((frames for frames, values in families.items() if restored == values), None)
        assert identity is not None, f"{name} restored partial or different positions"
        if name.startswith("sweep-"):
            f = case["frame"]
            assert identity == (() if f<50 else (50,) if f<96 else (50,96))
        rows.append([name, list(identity), *[result[key] for key in metrics]])
    report["controls"][group] = rows
for sample in samples:
    f, (x,y) = sample["frame"], sample["pixel"]
    offset = 4*(640*y+x)
    native = root/"native"/f"{f}-warp.rgba"
    matched = root/"stages"/f"{f}-feedback+prior1-warp.rgba"
    natural = root/"browser-history"/f"{f}-warp.rgba"
    reference, observed = native.read_bytes(), matched.read_bytes()
    assert len(reference) == len(observed) == 640*400*4
    counts = {}
    for i in range(0, len(reference), 4):
        lanes = "".join(c for j,c in enumerate("rgb") if reference[i+j] != observed[i+j])
        if lanes:
            counts[lanes] = counts.get(lanes,0)+1
    floats = {}
    for index, key in enumerate(["meshX","meshY","primaryX","primaryY","filteredRed","decayedRed"],1):
        raw = (root/"floating"/f"float-{f}-{index}-warp.rgba").read_bytes()
        assert len(raw) == 640*400*4
        floats[key] = struct.unpack_from("<f",raw,offset)[0]
    report["sources"].append({"frame": f, "xy": [x,y], "naturalWarpRgb": rgb(natural,x,y),
                              "matchedInputWarpRgb": rgb(matched,x,y), "nativeWarpRgb": rgb(native,x,y),
                              "differingWarpTexelsByChannelsAfterMatchingInputs": counts,
                              "matchedInputShaderFloat32": floats})
print(json.dumps(report,indent=1))
