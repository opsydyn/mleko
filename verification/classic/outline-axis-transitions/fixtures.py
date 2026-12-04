"""Keep the original three slopes exact, then build disjoint held-out rotation fixtures."""
import json
import math
from pathlib import Path
import random
import struct
import sys

root = Path(sys.argv[1])
source = Path(__file__).resolve().parent.parent / 'outline-axis-sweep' / 'counterexamples.json'
edges = [c['projectedVertices'] for c in json.loads(source.read_text())]
f32 = lambda v: struct.unpack('<f', struct.pack('<f', v))[0]
sheets = []
for axis in ['x', 'y']:
    for step in range(-128, 129):
        delta = step * 2**-22
        rows = []
        for base in edges:
            row = [f32(v + (delta if i % 2 == (axis == 'y') else 0)) for i, v in enumerate(base)]
            assert (row[2]-row[0], row[3]-row[1]) == (base[2]-base[0], base[3]-base[1])
            rows.append(row)
        sheets.append(dict(split='trace', axis=axis, step=step, rows=rows))

rng = random.Random(650123)
for sheet in range(12):
    rows = []
    for tile in range(240):
        # Include phases deliberately near subpixel half-grid boundaries, as well as uniform phases.
        phase = lambda: (rng.randrange(256)+0.5+rng.uniform(-0.025,0.025))/256 if sheet%2 else rng.random()
        x, y = tile%20*32+16+phase(), tile//20*32+16+phase()
        angle = math.radians(rng.choice([45,135,225,315]) + rng.choice([-1,1])*10**rng.uniform(-5,0))
        length = rng.uniform(1.5,12)
        end_x, end_y = x+length*math.cos(angle), y+length*math.sin(angle)
        rows.append([f32(x/320-1), f32(1-y/200), f32(end_x/320-1), f32(1-end_y/200)])
    sheets.append(dict(split='holdout', rows=rows))
root.mkdir(parents=True,exist_ok=True)
(root/'fixtures.json').write_text(json.dumps(sheets))
with (root/'vertices.bin').open('wb') as out:
    for sheet in sheets:
        rows = sheet['rows']
        out.write(struct.pack('<I',len(rows)))
        for row in rows: out.write(struct.pack('<4f',*row))
