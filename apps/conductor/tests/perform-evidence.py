"""Refuse a mixed or incomplete run before distributing the offline player."""
from pathlib import Path
import hashlib, json, re

root = Path(__file__).resolve().parents[1]
folder = root/'evidence'
def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
digest = sha(root/'dist/Carbon-Live.html')
names = """continuous-file perform perform-midi perform-handoff perform-live perform-simultaneous perform-render
    perform-loop perform-rotation perform-races perform-recovery safeguard-quota safeguard-restart
    safeguard-recovery live-recovery perform-disk perform-swap safeguard-motion""".split()
reports = {}
for name in names:
    item=reports[name]=json.loads((folder/(name+'.json')).read_bytes())
    assert item['playerSHA256']==digest, f'{name} used a different player'
    for k in ('network','remote','errors','requests'):
        assert not item.get(k), (name,k,item.get(k))
for source,expected in json.loads((folder/'safeguard-playback.json').read_bytes())['sha256'].items():
    assert sha(root/source)==expected, source
text=(folder/'regression.txt').read_text()
counts=dict(re.findall(r'^ℹ (tests|pass|fail|skipped|cancelled) (\d+)$',text,re.M))
assert int(counts['tests'])>0 and counts['pass']==counts['tests']
assert counts['fail']==counts['skipped']==counts['cancelled']=='0'
assert 'Parity passed for Ice, Lacquer, Phantom Midway and Taffeta' in text
print('Player SHA-256',digest)
print(counts['pass'],'regressions passed and',len(names),'browser reports match this player')
for name in ('perform-loop','perform-disk'):
    r=reports[name]
    movie,take=r['movie'],r['take']
    enc=take['film']['live']
    assert movie['decoded']==enc['encoded']==enc['written']==enc['scheduled']
    assert movie['exactStereo'] and movie['exactScore'] and enc['queued']==0
    print(name,movie['decoded'],'frames,',r['transportStop']['misses'],'transport misses,',
          take['clockAdjustments'],'clock corrections,',r['tailFrames'],'frames finished after Stop')
