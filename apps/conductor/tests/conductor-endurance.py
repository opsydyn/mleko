"""Unattended, real-time loop and scheduling test on the delivered offline page."""
import argparse
import hashlib
import json
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--seconds', type=int, default=180)
parser.add_argument('--leader', choices=['A', 'B'], default='A')
parser.add_argument('--player', type=Path, default=root / 'dist/Carbon-Conductor.html')
parser.add_argument('--output', type=Path)
args = parser.parse_args()
if args.seconds < 40:
    parser.error('Allow at least 40 seconds for both recordings to wrap.')
leader = int(args.leader == 'B')
out = args.output or root / ('evidence/endurance-' + args.leader + '.json')
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True, viewport={'width': 1440, 'height': 900})
    page.on('pageerror', lambda e: errors.append(str(e.stack or e)))
    page.on('request', lambda r: errors.append('Unexpected request ' + r.url[:80]))
    page.set_content(args.player.read_text())
    page.wait_for_function('()=>window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)')
    if leader:
        page.click('#deck1 .hwLead button')
    for i in range(2):
        page.click(f'#deck{i} .hwLoop button')
    assert page.evaluate('mleko.plan.master') == leader
    assert page.evaluate('[0,1].every(i=>mleko.transport.state(i).loop) && mleko.plan.conduct.enabled')
    page.evaluate((root / 'tests/conductor-observer.js').read_text())
    page.click('[data-action="together"] button')
    page.wait_for_function('()=>window.runningTime()>0')
    for target in [*range(30, args.seconds, 30), args.seconds]:
        page.wait_for_function('n=>runningTime()>=n', arg=target, timeout=60000, polling=80)
        print(page.evaluate('checkpoint()'), flush=True)
    data = page.evaluate('finish()')
    data.update(chromium=browser.version, leader=args.leader, errors=errors,
                playerSHA256=hashlib.sha256(args.player.read_bytes()).hexdigest())

checks = {
    'elapsed': data['seconds'] >= args.seconds and data['wall'] >= args.seconds * .97,
    'page': not errors and not data['issues'],
    'loop': min(data['wraps']) >= max(1, args.seconds // 40),
    'clock': data['unlocked'] == 0 and data['phase'] < 1e-6 and data['tempo'] < 1e-5,
    'audio': data['gaps'] == data['trims'] == data['late'] == data['stats']['misses'] == 0,
    'accounting': data['rows'] == data['starts'] == data['stats']['rendered'] == data['ended'],
    'cleanup': data['postPauseQueued'] == 0 and data['maxQueued'] < 180 and data['maxActive'] < 240,
    'choices': len(data['decisions']) >= args.seconds * .8 and len(set(d['focus'] for d in data['decisions'])) == 2,
    'visual': data['visualChecks'] > args.seconds * 1.5 and not data['stale'],
    'routing': data['continuityErrors'] == 0 and data['maxSeamStep'] < .2,
}
data['checks'] = checks
out.parent.mkdir(exist_ok=True, parents=True)
out.write_text(json.dumps(data, indent=2, allow_nan=False) + '\n')
print(json.dumps({k:v for k,v in data.items() if k not in ('decisions','history')}, indent=2))
if not all(checks.values()):
    raise SystemExit('Failed: ' + ', '.join(k for k,v in checks.items() if not v))
