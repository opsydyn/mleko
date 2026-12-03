"""Compare native final draws with independent changes to frame invert and static bInvert."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

reference, pack, output = (Path(x).resolve() for x in sys.argv[1:])
root = Path(__file__).resolve().parents[3]
fixture = (root / "verification/fixtures/animated-invert.milk").read_text()
baseline = json.loads((root / "verification/classic/animated-gamma/corpus.json").read_text())
output.mkdir(parents=True)
frames = (1, 30, 60, 90, 120)


def capture(name, source):
    directory = output / name
    directory.mkdir()
    preset = directory / "preset.milk"
    preset.write_bytes(source)
    env = dict(os.environ, WIDMO_TRACE=str(directory / "signals.f32"),
               WIDMO_TEXTURE_DIR=str(root / "packages/widmo/assets"))
    with (directory / "log").open("w") as log:
        subprocess.run([reference, preset, directory], env=env, check=True, stdout=log, stderr=log)
    result = []
    header = b"P6\n640 400\n255\n"
    for f in frames:
        data = (directory / f"{f}.ppm").read_bytes()
        assert data.startswith(header) and len(data) == len(header) + 640*400*3
        result.append(data[len(header):])
    return result


checks = {"frames": frames, "controls": {}, "originals": []}
for mode in ("classic", "composite"):
    source = fixture
    if mode == "composite":
        source = source.replace("PSVERSION_COMP=0", "PSVERSION_COMP=2") + "comp_1=`shader_body {ret=GetMain(uv);}\n"
    for static in (0, 1):
        raw = source.replace("bInvert=1", f"bInvert={static}")
        # Preserve the three downstream shader inputs, including raw signed and fractional values.
        literal = raw.replace("q3=invert;invert=-7;", f"q3={static};").replace(
            "q1=invert;invert=", f"q1={static};q2=").replace(";q2=invert;", ";")
        key = f"{mode}-{static}"
        actual = capture(key, raw.encode())
        control = capture(key+"-literal", literal.encode())
        assert actual == control
        flipped = capture(key+"-flip", literal.replace(f"bInvert={static}", f"bInvert={1-static}").encode())
        changed = []
        for a,b in zip(actual, flipped):
            if mode == "classic":
                assert all(x+y==255 for x,y in zip(a,b))
            else:
                assert a == b
            changed.append(sum(a[i:i+3] != b[i:i+3] for i in range(0,len(a),3)))
        checks["controls"][key] = {"animatedEqualsLiteral": True, "staticFlipChangedPixels": changed}

for row in baseline["rows"]:
    source = (pack / row["name"]).read_bytes()
    assert hashlib.sha256(source).hexdigest() == row["sha256"]
    pattern = rb"(?im)^(per_frame_\d+=\s*invert\s*=)[^;\r\n]+?(?=//|;|\r?$)"
    if not re.search(pattern, source):
        continue
    alternate, count = re.subn(pattern, rb"\g<1>9", source)
    assert count == 1
    original = capture(row["sha256"], source)
    assert original == capture(row["sha256"]+"-assigned9", alternate)
    checks["originals"].append({"name":row["name"],"sha256":row["sha256"],"forcedNineEqualsOriginal":True})
assert len(checks["originals"]) == 3
(output/"checks.json").write_text(json.dumps(checks,indent=2)+"\n")
