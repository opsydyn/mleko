"""Capture frame gamma before/after the native clamp and isolate the final draw."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

reference, pack, output = (Path(x).resolve() for x in sys.argv[1:])
root = Path(__file__).resolve().parents[3]
output.mkdir(parents=True)
frames = (1, 30, 60, 90, 120)
fixture = (root / "verification/fixtures/animated-gamma.milk").read_text()
rows = json.loads((root / "verification/classic/multi-images/corpus.json").read_text())["rows"]


def capture(path, name):
    dest = output / name
    dest.mkdir()
    env = dict(os.environ, WIDMO_TRACE=str(dest / "signals.f32"),
               WIDMO_GAMMA_TRACE=str(dest / "gamma.txt"),
               WIDMO_TEXTURE_DIR=str(root / "packages/widmo/assets"))
    with (dest / "log").open("w") as log:
        subprocess.run([reference, path, dest], env=env, stdout=log, stderr=log, check=True)
    trace = [list(map(float, line.split())) for line in (dest / "gamma.txt").read_text().splitlines()]
    assert len(trace) == 120 and all(f == i and post == max(0, min(8, raw))
                                     for i, (f, raw, post, static) in enumerate(trace))
    return trace


def image(name, frame):
    data = (output / name / f"{frame}.ppm").read_bytes()
    header = b"P6\n640 400\n255\n"
    assert data.startswith(header) and len(data) == len(header) + 640*400*3
    return data[len(header):]


report = {"originals": [], "controls": {}}
for row in rows:
    if row.get("error") != "per_frame: Error: Unsupported animated parameter gamma":
        continue
    path = pack / row["name"]
    assert hashlib.sha256(path.read_bytes()).hexdigest() == row["sha256"]
    trace = capture(path, row["sha256"])
    report["originals"].append({"name":row["name"], "sha256":row["sha256"],
        "range":[min(x[1] for x in trace),max(x[1] for x in trace)],
        "checkpoints":[trace[i-1] for i in frames]})
assert len(report["originals"]) == 6

for mode in ("classic", "echo", "composite"):
    source = fixture
    if mode == "echo":
        source = source.replace("fVideoEchoAlpha=0","fVideoEchoAlpha=0.72")
    if mode == "composite":
        source = source.replace("PSVERSION_COMP=0","PSVERSION_COMP=2")+"comp_1=`shader_body {ret=GetMain(uv);}\n"
    # Preserve the downstream q reads, including their raw, out-of-range values.
    literal = source.replace("q3=gamma;gamma=9;", "q3=1.5;").replace("q1=gamma;gamma=", "q1=1.5;q2=").replace(";q2=gamma;", ";")
    names = []
    for variant, text in (("animated",source),("literal",literal),("static3",literal.replace("fGammaAdj=1.5","fGammaAdj=3"))):
        name = f"{mode}-{variant}"
        path = output / (name+".milk")
        path.write_text(text)
        trace = capture(path,name)
        if variant == "animated":
            selected = [trace[i-1] for i in frames]
            assert [x[1:] for x in selected] == [[v,max(0,min(8,v)),1.5] for v in (-2,0,2.5,8,12)]
        names.append(name)
    changed = []
    for f in frames:
        a,b,c = [image(name,f) for name in names]
        assert a == b
        delta = bytes(abs(x-y) for x,y in zip(b,c))
        changed.append(sum(max(channels)>16 for channels in zip(delta[::3],delta[1::3],delta[2::3])))
        assert (b==c) if mode=="composite" else changed[-1]>0
    report["controls"][mode] = {"animatedEqualsLiteral":list(frames),"trace":selected,"staticChangePixelsAbove16":changed}
(output/"checks.json").write_text(json.dumps(report,indent=2)+"\n")
