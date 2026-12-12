"""Recheck the comparator inputs, browser images and every checkpoint."""
from pathlib import Path
import hashlib, json, sys

here = Path(__file__).resolve().parent
base = here.parent / 'frame-60-4.1.8'
manifest, output = map(Path,sys.argv[1:])
def read(path):
    return json.loads(path.read_text())
def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
before = read(base/'after.json')
prior = read(base/'png-hashes.json')
native = read(here.parent/'blur-4.1.8/png-hashes.json')
rows, changed = [], []
def specs(suite):
    yield from suite.get('specs',[])
    for child in suite.get('suites',[]):
        yield from specs(child)
for i in range(6):
    entries = read(manifest/f'batch{i}.json')
    report = read(output/f'run{i}.json')
    assert not report['errors'] and not report['stats']['unexpected']
    paths = {}
    for spec in specs(report):
        test, = spec['tests']
        result, = test['results']
        assert result['status']=='passed'
        video, = [a for a in result['attachments'] if a['name']=='video']
        paths[spec['title'].removeprefix('native comparison ')]=Path(video['path']).parent/'comparison'
    ledger = read(output/f'ledger{i}.json')
    assert ledger['projectM']=='4.1.8'
    rows.extend(ledger['rows'])
    for item in entries:
        name = item['name']
        assert item['projectM']=='4.1.8'
        assert sha(Path(item['file'])) == native[name]['sha256'] == item['sha256']
        for frame in ['1','30','60','90','120']:
            path = frame+'.png'
            assert sha(Path(item['reference'])/path)==native[name]['frames'][frame]['native']
            image = sha(paths[name]/path)
            if image!=prior[name][frame]:
                changed.append([name,frame,image])
rows.sort(key=lambda r:r['name'])
assert len(rows)==552
assert [r['name'] for r in rows]==sorted(r['name'] for r in before['rows'])
diffs = [r for r in rows if r not in before['rows']]
print(json.dumps(dict(passed=len(rows), checkpoints=len(rows)*5, changedImages=changed, changedRows=diffs),indent=2))
