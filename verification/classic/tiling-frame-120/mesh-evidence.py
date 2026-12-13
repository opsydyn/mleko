"""Measure the two causal warp samples, their native triangles and the actual Mleko mesh."""
import json
import math
from pathlib import Path
import runpy
import struct
import subprocess
import sys

SITES = {50: (148, 372), 96: (560, 351)}
here = Path(__file__).resolve().parent
prior = runpy.run_path(str(here.parent / "tiling-frame-39/verify-vertices.py"))
volume, runtime, preset = map(Path, sys.argv[1:])
# Evaluate the public importer from the supplied checkout with its actual synthetic signal binding.
export = """
import {readFileSync} from 'node:fs';
import {importMilk} from './packages/mleko/src/import-milk';
const src=importMilk(readFileSync(process.argv[1],'utf8'));
if(src.kind!=='graph')throw Error('Expected GPU graph');
const {input}=src.scene, u=new Float32Array(input.uniformFloats??16), s=new Float32Array(input.storageFloats);
const result={};
for(let f=1; f<=96; f++) {
  input.fill(f-1,640,400,u,s);
  if(f===50 || f===96) result[f]=Array.from(s.slice(33,33+33*25*2));
}
console.log(JSON.stringify(result));
"""
browser = json.loads(subprocess.check_output(["bun", "-e", export, preset], cwd=runtime))
results = []
for frame, site in SITES.items():
    probe = volume / f"float-{frame}"
    output = list(struct.iter_unpack("<8f", (probe / "mesh" / f"{frame}-triangle-output.f32").read_bytes()))
    grid = prior["native_grid"](output)
    def mleko(gx, gy):
        i = (33 * gy + gx) * 2
        return browser[str(frame)][i:i+2]

    uv = {name: prior["texel_pair"](probe / name / f"{frame}.rg32f", site)
          for name in ("mesh", "sample", "colors")}
    base = [math.floor(uv["sample"][axis] * size - .5) for axis, size in enumerate((640, 400))]
    image = (volume/"native"/f"{frame}-feedback.rgba").read_bytes()
    footprint = [[image[4 * ((base[1]+j) * 640 + base[0]+i)] for i in range(2)] for j in range(2)]
    warp = (volume/"native"/f"{frame}-warp.rgba").read_bytes()
    stored = warp[4 * (site[0]+site[1]*640)]
    triangles = [{"grid": p, "native": grid[p], "mleko": mleko(*p)} for p in prior["triangle_at"](output, site)]
    equality = [sum(native[a] == mleko(*p)[a] for p, native in grid.items()) for a in (0,1)]
    results.append({"frame":frame,"pixel":site,"nativeTriangle":triangles,"matchingVertexAxesOf825":equality,
                    "nativeInterpolatedUv":uv["mesh"],"nativePrimaryUv":uv["sample"],"sourceTopLeft":base,
                    "sourceRed":footprint,"nativeFilteredRedTimes255":uv["colors"][0]*255,
                    "nativePreStoreRedTimes255":uv["colors"][1]*255,"nativeStoredRed":stored})
print(json.dumps(results, indent=2))
