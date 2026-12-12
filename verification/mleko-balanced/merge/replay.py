"""Compare the consolidated production bundle against every approved Balanced preview."""
import hashlib, json, sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root))
from probes_balanced import after
from sweep import out, run

bundle = 'ffdb811c5b0aa5617f691207d37e08b19be1eb6df88a3c82492ace202cbfe219'
src = after.replace('0f9e0d86ea38880f7a4759e66b6b5b33dd5f29e77c21d5bb2448f8d4485e5f8d', bundle)
src = src.replace('D3(f,Pe)', 'O3(f,Me)').replace('(Pe.set(', '(Me.set(')
approved = json.loads((root/'study.json').read_text())
assert approved['manifest'] == json.loads((out/'manifest.json').read_text())
rows = []
for case in approved['rows']:
    index, width = case['index'], case['width']
    raw, meta = run(src, index, width, 480)
    digest = hashlib.sha256(raw).hexdigest()
    assert len(raw) == 120*320*180*3
    assert digest == case['balanced']['hash'], (index, width, digest)
    rows.append(dict(index=index, width=width, sha256=digest, gpu=meta))
    print(index+1, width, digest[:12], flush=True)
assert len(rows) == 26
with (out/'replay.json').open('x') as f:
    json.dump(dict(bundle=bundle, rows=rows), f, indent=2)
    f.write('\n')
