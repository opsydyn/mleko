"""Generate single-frame, single-stage, single-byte and single-coordinate interventions."""
from pathlib import Path
import json
import struct
import sys

here = Path(__file__).resolve().parent
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
native = Path(sys.argv[2]) if len(sys.argv) > 2 else None
samples = json.loads((here / "warp-samples.json").read_text())

def save(group, rows):
    (out / (group + ".json")).write_text(json.dumps(rows))

def case(name, frame, stages=(), **options):
    return {"id": name, "frame": frame, "input": {stage: stage for stage in stages}, **options}

def draws(frame):
    return [case(f"{frame}-{stage}", frame, [stage]) for stage in
            ("feedback","prior1","warp","fill","shapes","basic","overlay","blur1")]

save("sweep", [case("baseline",120), *draws(120)] +
     [case(f"sweep-{frame:03}",frame,["overlay"]) for frame in range(1,120)])
stage_cases = []
for frame in (49, 50, 95, 96):
    stage_cases += draws(frame)
    stage_cases.append(case(f"{frame}-feedback+prior1",frame,["feedback","prior1"],
                            outputs=["warp","fill","shapes","basic","overlay"]))
save("stages", stage_cases)
float_cases, corner_cases, single_cases, both_vertices = [], [], [], {}
for sample in samples:
    f = sample["frame"]
    x,y = sample["pixel"]
    single_cases.append(case(f"single-{f}", f, ["warp"], points=[[x,y,0]]))
    mesh = sample["nativeInterpolatedUv"]
    primary = sample["nativePrimaryUv"]
    triangle = [(c["grid"][0]+33*c["grid"][1], *c["native"]) for c in sample["nativeTriangle"]]
    grids = {"tri": triangle}
    if native:
        vertices = {}
        raw = (native/f"float-{f}"/"mesh"/f"{f}-triangle-output.f32").read_bytes()
        for gx, gy, _, _, u, v, _, _ in struct.iter_unpack("<8f",raw):
            i = round((gx+1)*16) + 33*round((1-gy)*12)
            assert vertices.setdefault(i,(u,v)) == (u,v)
        assert len(vertices) == 825
        grids["grid"] = [(i, *value) for i,value in vertices.items()]
    for size,grid in grids.items():
        for lane in ("xy","x","y"):
            points = [[i, u if "x" in lane else None, v if "y" in lane else None] for i,u,v in grid]
            for source,stages in (("matched",["feedback","prior1"]),("natural",[])):
                float_cases.append(case(f"{f}-{size}-{lane}-{source}",f,stages,vertices={f:points},outputs=["warp"]))
            if size == "tri" and lane == "y":
                both_vertices[f] = points
                for mask in range(1,7):
                    selected = [p for j,p in enumerate(points) if mask & (1<<j)]
                    corner_cases.append(case(f"{f}-corner-{mask}",f,vertices={f:selected},outputs=["warp"]))
    for variant in range(1,7):
        for source,stages in (("matched",["feedback","prior1"]),("natural",[])):
            float_cases.append(case(f"{f}-override{variant}-{source}",f,stages,outputs=["warp"],
                                    fg=[f,x,y,variant,0,0,*mesh,*primary,0,1]))
        float_cases.append(case(f"float-{f}-{variant}",f,["feedback","prior1"],debug=True,
                                outputs=["warp"],fg=[f,x,y,0,variant,0,0,0,0,0,0,1]))
save("bytes", single_cases + [dict(single_cases[1],id="two-red-bytes",first=single_cases[0])])
save("corners", corner_cases + [case("combined-y-triangles",96,vertices=both_vertices)])
save("floating", float_cases)
