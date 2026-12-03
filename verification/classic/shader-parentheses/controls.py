"""Run with an instrumented projectM reference, pinned preset pack and fresh output directory."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

reference, pack, output = (Path(arg).resolve() for arg in sys.argv[1:])
root = Path(__file__).resolve().parents[3]
frames = (1, 30, 60, 90, 120)
output.mkdir(parents=True)
baseline = json.loads((root / 'verification/classic/animated-darken/corpus.json').read_text())


def capture(name, source):
    dest = output / name
    dest.mkdir()
    preset = dest / 'preset.milk'
    preset.write_bytes(source)
    env = dict(os.environ, WIDMO_SHADER_DUMP=str(dest), WIDMO_TRACE=str(dest / 'signals.f32'),
               WIDMO_TEXTURE_DIR=str(root / 'packages/widmo/assets'))
    with (dest / 'log').open('w') as log:
        subprocess.run([reference, preset, dest], env=env, check=True, stdout=log, stderr=log)
    return dest


originals = {}
for row in baseline['rows']:
    if row.get('error') != 'Expected closing shader parenthesis':
        continue
    source = (pack / row['name']).read_bytes()
    assert hashlib.sha256(source).hexdigest() == row['sha256']
    dest = capture(row['sha256'], source)
    expression = next(line.strip() for line in source.decode('latin1').splitlines()
                      if 'texsize.zx*(q3,q3)' in line)
    lowered = next(line.strip() for line in (dest / 'warp.glsl').read_text().splitlines()
                   if '(uv2 = ' in line and '(_c7).zx,vec2 ((_qa).z)' in line)
    originals[row['name']] = dict(source=expression, glsl=lowered)

fixture = (root / 'verification/fixtures/shader-comma.milk').read_bytes()
group = capture('group', fixture)
first = capture('first', fixture.replace(b'(0.125,0.875)', b'0.125').replace(b'(uv_orig.x,uv_orig.y)', b'uv_orig.x'))
last = capture('last', fixture.replace(b'(0.125,0.875)', b'0.875').replace(b'(uv_orig.x,uv_orig.y)', b'uv_orig.y'))
metrics = {}
for frame in frames:
    filename = f'{frame}.ppm'
    actual, expected, alternative = ((d / filename).read_bytes() for d in (group, first, last))
    header = b'P6\n640 400\n255\n'
    assert actual == expected and actual.startswith(header)
    red = actual[len(header)::3]
    assert len(red) == 640 * 400 and set(red) == {32} and set(alternative[len(header)::3]) == {223}
    metrics[frame] = dict(equalFirstPixels=len(red), differingLastPixels=len(red))
(output / 'checks.json').write_text(json.dumps(dict(originals=originals, fixture=metrics), indent=2) + '\n')
