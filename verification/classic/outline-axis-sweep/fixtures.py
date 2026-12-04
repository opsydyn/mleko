"""Create disjoint calibration and validation sheets of projected float32 vertices."""
import itertools
import json
import math
from pathlib import Path
import random
import struct
import sys

root = Path(sys.argv[1])
root.mkdir(parents=True, exist_ok=True)
f32 = lambda n: struct.unpack("<f", struct.pack("<f", n))[0]
tile = 32
capacity = 20 * 12
calibration = []
for sx, sy, span, epsilon, phase in itertools.product(
    [-1, 1], [-1, 1], [1.25, 4.91, 8.375],
    [0, -0.03, 0.03, -0.004, 0.004, -0.0002, 0.0002, -0.00001, 0.00001], range(16)
):
    calibration.append((sx*span, sy*(span+epsilon), (phase+0.15)/16, ((7*phase+3)%16+0.35)/16))
validation = []
# Hexagon edge vectors for held-out radii, rotation offsets, both vertex orders and fresh phases.
for radius, rotation, reverse, phase in itertools.product(
    [2.43, 6.945, 10.61], [0, 0.000013, -0.000057, 0.0017, -0.009, 0.17, -1.3, 12.5],
    [-1,1], range(9)
):
    for i in range(6):
        a = math.radians(45+rotation+i*60)
        b = math.radians(45+rotation+(i+reverse)*60)
        validation.append((radius*(math.cos(b)-math.cos(a)),radius*(math.sin(b)-math.sin(a)),
                           (phase+0.41)/9, ((5*phase+1)%9+0.71)/9))
sheets = []
for split, lines in [('calibration',calibration),('validation',validation)]:
    random.Random(317 if split=='calibration' else 821).shuffle(lines)
    for offset in range(0,len(lines),capacity):
        rows = []
        for i,(dx,dy,px,py) in enumerate(lines[offset:offset+capacity]):
            x = (i%20)*tile+16+px
            y = (i//20)*tile+16+py
            rows.append([f32(x/320-1),f32(1-y/200),f32((x+dx)/320-1),f32(1-(y+dy)/200)])
        sheets.append(dict(split=split,rows=rows))
(root/'fixtures.json').write_text(json.dumps(sheets))
with (root/'vertices.bin').open('wb') as out:
    for sheet in sheets:
        out.write(struct.pack('<I',len(sheet['rows'])))
        for r in sheet['rows']:out.write(struct.pack('<4f',*r))
