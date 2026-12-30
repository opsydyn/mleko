"""Re-run the stereo boundary checks through the shared Duplex recorder.

The historical Take test expected an automatic stop at 900 seconds or
256 MiB. Exercise a 960-second recording at each rate and both sides of
the RIFF/RF64 boundary. This uses the real signed PCM processor, transfer
protocol and native frame validator with a simulated writable file.
"""
import hashlib
import json
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
html = (root / 'dist/Carbon-Take.html').read_bytes()
code = (root / 'src/carbon-recorder.mjs').read_text().split('export ', 1)[1].strip()
assert code in html.decode(), 'Rebuild the offline player before testing.'
subprocess.run(['node', 'tests/duplex-recorder-stream.mjs'], cwd=root, check=True)
report = json.loads((root / 'evidence/conductor-duplex-stream.json').read_text())
report['playerSHA256'] = hashlib.sha256(html).hexdigest()
assert {run['sampleRate'] for run in report['runs']} == {44100, 48000, 96000}
for run in report['runs']:
    assert run['seconds'] > 900
    assert run['checkedStereoSamples'] == run['frames'] * 2
assert any(run['bytes'] > 256 * 1024 * 1024 for run in report['runs'])
assert report['headerBoundary']['headerBytes'] == 80
(root / 'evidence/conductor-take-limits.json').write_text(json.dumps(report, indent=2) + '\n')
