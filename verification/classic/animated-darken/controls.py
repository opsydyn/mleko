"""Isolate the final filter flags from numeric frame-register writes in native projectM."""
import hashlib
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import sys

reference, pack, work = (Path(x).resolve() for x in sys.argv[1:])
root = Path(__file__).resolve().parents[3]
fixture = (root / "verification/fixtures/animated-darken.milk").read_text()
baseline = json.loads((root / "verification/classic/animated-invert/corpus.json").read_text())
work.mkdir(parents=True)
frames = (1, 30, 60, 90, 120)


def capture(name, source, trace=False):
    dest = work / name
    dest.mkdir()
    preset = dest / "preset.milk"
    preset.write_bytes(source)
    env = dict(os.environ, MLEKO_TRACE=str(dest / "signals.f32"),
               MLEKO_TEXTURE_DIR=str(root / "packages/mleko/assets"))
    if trace:
        env["MLEKO_Q_TRACE"] = str(dest / "q.bin")
    with (dest / "log").open("w") as log:
        subprocess.run([reference, preset, dest], env=env, check=True, stdout=log, stderr=log)
    header = b"P6\n640 400\n255\n"
    images = []
    for frame in frames:
        data = (dest / f"{frame}.ppm").read_bytes()
        assert data.startswith(header) and len(data) == len(header)+640*400*3
        images.append(data[len(header):])
    return images


# Literal downstream reads keep the warp identical while each final-filter flag is toggled.
literal = re.sub(r'^per_frame_init_1=.*$', 'per_frame_init_1=q7=1;q8=0;q9=0;', fixture, flags=re.M)
literal = literal.replace("q1=darken;q2=brighten;q3=solarize;darken=", "q1=1;q2=0;q3=0;q4=").replace(
    "brighten=1-darken;solarize=darken*.5;q4=darken;q5=brighten;q6=solarize;", "q5=1-q4;q6=q4*.5;")
report = {"frames":frames,"paths":{},"originals":[]}
for mode in ("classic","composite"):
    def version(source):
        if mode == "composite":
            source = source.replace("PSVERSION_COMP=0","PSVERSION_COMP=2")+"comp_1=`shader_body {ret=GetMain(uv);}\n"
        return source.encode()

    actual = capture(mode+"-animated", version(fixture), trace=True)
    records = list(struct.iter_unpack("<41d", (work / (mode+"-animated") / "q.bin").read_bytes()))
    assert len(records) == 120
    for tick, row in enumerate(records):
        value = -2 if tick<20 else 0 if tick<50 else .25 if tick<80 else 1 if tick<110 else 3
        assert row[0] == tick and row[9:18] == (1,0,0,value,1-value,.5*value,1,0,0)
    off = literal.replace("bDarken=1","bDarken=0")
    base = capture(mode+"-off", version(off))
    measurements = {}
    for flag in ("Darken","Brighten","Solarize"):
        on = capture(mode+"-"+flag,version(off.replace("b"+flag+"=0","b"+flag+"=1")))
        if flag == "Darken":
            assert actual == on
        changed = []
        residual = []
        transform = {
            "Darken": lambda x: round(x*x/255),
            "Brighten": lambda x: 255-round((255-x)**2/255),
            "Solarize": lambda x: min(255,2*round(x*(255-x)/255)),
        }[flag]
        lut = bytes(transform(x) for x in range(256))
        for a,b in zip(base,on):
            if mode == "composite":
                assert a == b
            else:
                assert a != b
                residual.append(max(abs(x-y) for x,y in zip(a.translate(lut),b)))
            changed.append(sum(a[i:i+3]!=b[i:i+3] for i in range(0,len(a),3)))
        if residual:
            assert max(residual) <= 2
        measurements[flag] = {"changedPixels":changed,"maxByteErrorFromFilter":residual}
    report["paths"][mode] = {"matchedRegisterFrames":len(records),"animatedEqualsLiteral":True,"filters":measurements}

for row in baseline["rows"]:
    source = (pack / row["name"]).read_bytes()
    assert hashlib.sha256(source).hexdigest()==row["sha256"]
    pattern = rb"(?im)^(per_frame_\d+=\s*(?:darken|brighten|solarize)\s*=)[^;\r\n]+?(?=//|;|\r?$)"
    forced, count = re.subn(pattern,rb"\g<1>9",source)
    if count:
        assert capture(row["sha256"],source) == capture(row["sha256"]+"-forced",forced)
        report["originals"].append({"name":row["name"],"sha256":row["sha256"],"forcedAssignments":count,"identicalCheckpoints":list(frames)})
assert len(report["originals"])==2
(work/"checks.json").write_text(json.dumps(report,indent=2)+"\n")
