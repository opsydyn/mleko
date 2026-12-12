"""Apply the historical onset and readback tests to the instrumented Flower graph."""
from pathlib import Path
import json
import sys

here = Path(__file__).resolve().parent
algorithm = (here.parent/'audio-sync/long-analysis.py').read_text()
assert algorithm.count('graph["pipelines"] != 8') == 1
root = Path(sys.argv[1])
repeat = "--repeat" in sys.argv
label = "repeat" if repeat else "sync"
result = {}
for name, pipelines, passes in [('before',85,145),('after',21,81)]:
    raw = json.loads((root/f'{name}-{label}.json').read_text())
    scope = {'__name__':'analysis'}
    exec(algorithm.replace('graph["pipelines"] != 8',f'graph["pipelines"] != {pipelines}'),scope)
    assert set(raw['routes']) == ({'file'} if repeat else {'file','line'})
    assert raw['profile'] == 'authentic'
    result[name] = {}
    for route, row in raw['routes'].items():
        assert not row['pageErrors'] and not row['beforeClose']['fallback']
        n = len(row['intervalTenthsMs'])+1
        assert row['sizes'] == {'1920x1080':n}
        assert row['draws'] == {str(passes):n}
        closed = row['afterClose']
        assert closed['textures']==closed['destroyedTextures']
        assert closed['buffers']==closed['destroyedBuffers']
        assert closed['destroyedDevices']==closed['unconfigured']==1
        result[name][route] = scope['report_route'](row,route)
    identity = [raw[k] for k in ('duration','presetSha256','fileSha256','chrome')]
    if name == 'before':
        baseline = identity
    else:
        assert identity == baseline
print(json.dumps(result,indent=2))
