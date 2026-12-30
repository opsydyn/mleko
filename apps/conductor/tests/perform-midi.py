"""Record MIDI CC 19 through both desks in the offline Perform player."""
import hashlib
import json
import os
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright
from conductor_midi import emulate


root = Path(__file__).resolve().parents[1]
html = (root / 'dist/Carbon-Live.html').read_bytes()
url = 'https://perform.test/midi'
report = dict(playerSHA256=hashlib.sha256(html).hexdigest(), virtualMIDI=True, errors=[], remote=[])
steps = [('perform', 32), ('compose', 109), ('perform', 73)]
ram = Path('/dev/shm')
if ram.is_dir() and shutil.disk_usage(ram).free > 512*2**20:
    os.environ['TMPDIR'] = str(ram)

with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which('chromium'), args=['--mute-audio']) as browser:
    report['chromium'] = browser.version
    page = browser.new_page(offline=True, viewport=dict(width=1440, height=900))
    page.route(url, lambda route: route.fulfill(body=html, content_type='text/html'))
    page.add_init_script(emulate)
    page.on('pageerror', lambda e: report['errors'].append(str(e)))
    page.on('request', lambda r: report['remote'].append(r.url)
            if r.url != url and r.url.startswith('http') else None)
    page.goto(url)
    js, wait = page.evaluate, page.wait_for_function
    wait('()=>window.mleko?.desk && mleko.stage.last && !mleko.take.read().busy', timeout=65000)
    assert js("mleko.desk.mode==='perform' && mleko.trace.linked && mleko.take.read().film.enabled")
    assert js('permissionsRequested') == []
    page.click('#pfVideo')
    assert not js('mleko.take.read().film.enabled')
    for key in ('open', 'midi'):
        page.click(f'[data-port-key="{key}"] button')
    wait('mleko.port.read().io.selected==="virtual-pad"')
    assert js('permissionsRequested') == [dict(sysex=False)]
    if js('mleko.port.read().state.pickup'):
        page.click('[data-port-key="pickup"] button')
    page.keyboard.press('Escape')
    wait('!portPanel.open')
    page.click('#deck0 .hwPlay button')
    wait('mleko.transport.state(0).time>.35')
    page.click('[data-take="record"] button')
    wait('mleko.take.read().status==="recording" && mleko.take.read().seconds>.2')
    start = js('mleko.take.read().startFrame')
    assert start is not None
    for i, (mode, value) in enumerate(steps):
        if i:
            page.click(f'[data-desk-key="{mode}"] button')
        assert js('mleko.desk.mode') == mode
        js('sendMidi', [176, 19, value])
        before = js('mleko.take.read()')
        assert before['linked'] and before['startFrame'] == start and not before['film']['enabled'], before
        assert js('mleko.transport.state(0).playing && mleko.trace.read().writing')
        wait('s=>mleko.take.read().seconds>s+.25', arg=before['seconds'])

    # Drop the device while recording. A stale event must never reach the take.
    assert js('unplug()') == 1
    assert not js('mleko.port.read().io.selected')
    js('sendMidi', [176, 19, 127])
    wait('s=>mleko.take.read().seconds>s+.25', arg=js('mleko.take.read().seconds'))
    assert js('mleko.port.read().overrides') == {}
    page.click('[data-take="stop"] button')
    wait('mleko.take.read().status==="ready" && !mleko.take.read().busy')
    js('mleko.transport.pause()')
    take = js('mleko.take.read()')
    assert take['paired'] and not take['error'] and take['startFrame'] == start, take
    assert take['moves'] == len(steps) and not take['film'].get('live'), take
    points = js("""() => {
        const take=mleko.take, passes=take.passes, target='ring.morph';
        return Array.from({length:passes.count}, (_,i)=>passes.points(i,target)).flat()
            .map(({frame})=>({frame,value:take.sample(frame).values[target]}));
    }""")
    assert len(points) == len(steps), points
    previous = -1
    for point, (mode, value) in zip(points, steps):
        assert previous < point['frame'] < take['frames'], points
        assert abs(point['value'] - value/127) < 1e-6, points
        previous = point['frame']
        point.update(mode=mode, cc19=value)
    assert not report['errors'] and not report['remote'], report
    report.update(points=points, target='ring.morph', hotUnplug=True, liveVideo=False,
                  frames=take['frames'], sampleRate=take['sampleRate'], startFrame=start)

(root / 'evidence').mkdir(exist_ok=True)
(root / 'evidence/perform-midi.json').write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
print(report)
