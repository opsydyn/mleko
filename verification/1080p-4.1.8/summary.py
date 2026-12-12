"""Summarize the extended capture while retaining the historical onset algorithm."""
from pathlib import Path
import json
import sys

here = Path(__file__).resolve().parent
source = (here.parent / 'audio-sync/long-analysis.py').read_text()
# This build has two additional passes. Keep the historical eight-pass gate intact on disk.
assert source.count('graph["pipelines"] != 8') == 1
scope = {"__name__": "timing"}
exec(compile(source.replace('graph["pipelines"] != 8', 'graph["pipelines"] != 10'),
             'long-analysis.py', 'exec'), scope)
folder = Path(sys.argv[1])
raw = json.loads((folder / "long.json").read_text())
assert raw['profile'] == 'authentic'
summary = {k: v for k, v in raw.items() if k != 'routes'}
summary['routes'] = {}

def resources(row):
    before = row['beforeClose']
    after = row['afterClose']
    assert not before['fallback']
    keys = ('textures','destroyedTextures','buffers','destroyedBuffers','pipelines')
    counts = {key: [min(r[key] for r in row['resources']), max(r[key] for r in row['resources'])] for key in keys}
    return dict(range=counts, beforeClose=before, afterClose=after,
                balanced=after['textures']==after['destroyedTextures'] and
                after['buffers']==after['destroyedBuffers'] and
                after['destroyedDevices']==after['unconfigured']==1)

native = json.loads((folder / "hd/native.json").read_text())
alignment = json.loads((folder / "hd/alignment.json").read_text())
assert native['version'] == '4.1.8' and len(native['presets']) == 4
assert alignment['frames'] == 3600
assert all(p['trace'] == alignment['hash'] for p in native['presets'])
assert set(raw['routes']) == {'file','line'}

def capture(name):
    report = json.loads((folder / f"hd/{name}.json").read_text())
    assert report['bundle'] in raw['bundles'].values()
    assert report['profile'] == raw['profile'] and report['chrome'] == raw['chrome']
    assert [(p['name'], p['sha256']) for p in report['presets']] == [
        (p['name'], p['sha256']) for p in native['presets']
    ]
    return report['presets']

for name,row in raw['routes'].items():
    frames = len(row['intervalTenthsMs']) + 1
    assert not row['pageErrors'] and row['sizes']=={'1920x1080': frames}
    assert row['draws']=={'10': frames}, row['draws']
    result = scope['report_route'](row, name)
    result['resources'] = resources(row)
    summary['routes'][name] = result

summary['live'] = []
for row in capture('live'):
    intervals = row['intervals']
    assert row['sizes'] == {'1920x1080':len(intervals)+1}
    assert sum(intervals) >= 59000 and min(intervals) >= 0
    stats = scope['frame_stats']([(i,0,v) for i,v in enumerate(intervals)], set())
    summary['live'].append(dict(name=row['name'], resources=resources(row), cadence=stats,
                                sameTimestamp=intervals.count(0),
                                fps=1000*len(intervals)/sum(intervals), pipelines=row['pipelines']))

summary['feedback'] = []
for row in capture('feedback'):
    frames = row['frames']
    assert [f['n'] for f in frames] == native['checkpoints']
    for f in frames:
        assert f['pass'] == (f['mae'] <= 3 and f['changed'] <= .03 and
                             all(v is None or v >= .9 for v in [f['precision'],f['recall']]))
    summary['feedback'].append(dict(name=row['name'], checks=len(frames),
        passes=sum(f['pass'] for f in frames), exact=sum(f['mae']==0 for f in frames),
        firstMiss=next((f['n'] for f in frames if not f['pass']), None),
        maxMAE=max(f['mae'] for f in frames), maxChanged=max(f['changed'] for f in frames)))
(folder/'summary.json').write_text(json.dumps(summary,indent=2)+'\n')
