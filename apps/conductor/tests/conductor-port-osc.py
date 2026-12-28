"""Drive the packed Port player from a real loopback UDP sender, with no external requests."""
from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
import re
import shutil
import socket
import struct
import subprocess
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html = root / 'dist/Carbon-Port.html'
report = dict(playerSHA256=hashlib.sha256(html.read_bytes()).hexdigest(),
              errors=[], requests=[], datagrams=0)


@contextmanager
def bridge():
    command = ['node', 'tools/port-osc.mjs', '--http', '0', '--udp', '0']
    proc = subprocess.Popen(command, cwd=root, stdout=subprocess.PIPE, text=True)
    try:
        banner = proc.stdout.readline()
        address = re.search(r'http://127\.0\.0\.1:[0-9]+/', banner)
        assert address, banner
        yield address.group()
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
                raise
        proc.stdout.close()


def message(path, value):
    address = path.encode('ascii') + b'\0'
    address += bytes(-len(address) % 4)
    if isinstance(value, bool):
        return address + (b',T\0\0' if value else b',F\0\0')
    if isinstance(value, int):
        return address + b',i\0\0' + struct.pack('>i', value)
    return address + b',f\0\0' + struct.pack('>f', value)


def bundle(*items):
    return b'#bundle\0' + struct.pack('>Q', 1) + b''.join(
        struct.pack('>I', len(item)) + item for item in items)


with bridge() as url, sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser, socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sender:
    report['chromium'] = browser.version
    # Offline emulation also blocks the loopback HTTP bridge. Restrict HTTP
    # to its two exact endpoints instead. Keep audio processors on local blobs.
    page = browser.new_page(viewport=dict(width=1480, height=1010), service_workers='block')
    page.set_default_timeout(12000)

    def allow_local(route):
        path = route.request.url
        if path in [url, url + 'osc'] or path.startswith(('blob:', 'data:')):
            route.continue_()
        else:
            report['requests'].append(path[:100])
            route.abort()

    page.route('**/*', allow_local)
    page.on('pageerror', lambda e: report['errors'].append(str(e.stack or e)))
    js, wait = page.evaluate, page.wait_for_function
    page.goto(url)
    wait("""()=>window.mleko?.port && mleko.stage?.last && !mleko.busy &&
        [0,1].every(i=>mleko.deck(i)?.separated)""", timeout=60000)
    assert js('mleko.source') == (root / 'Port.mleko').read_text()
    assert js("""()=>{const io=mleko.port.read().io;
      return !io.connected && !io.ready && !io.enabled && !io.waiting}""")
    report['optIn'] = True

    def toggle():
        page.click('#stageExpand [data-port-key="open"] button')
        wait("document.getElementById('portPanel').open")
        page.click('#portPanel [data-port-key="osc"] button')

    def leave():
        page.keyboard.press('Escape')
        wait("!document.getElementById('portPanel').open")

    toggle()
    wait('mleko.port.read().io.ready')
    port = js('mleko.port.read().io.port')
    assert isinstance(port, int) and 1 <= port <= 65535
    leave()
    print('Local bridge connected', flush=True)

    def send(payload):
        report['datagrams'] += 1
        assert sender.sendto(payload, ('127.0.0.1', port)) == len(payload)

    mix = "+document.getElementById('mix').value"
    initial = js(mix)
    send(bundle(message('/port/mix', 0.09), message('/port/morph', 0.4)[:-1]))
    send(message('/port/mix', float('nan')))
    send(message('/port/scatter', 0.875))
    wait("mleko.stage.last.params['ring.scatter']===0.875")
    assert js(mix) == initial
    report['invalidIgnored'] = True

    # These messages cross separate processes using actual OSC wire bytes.
    send(bundle(message('/port/mix', 0.625), message('/port/morph', 0.75)))
    wait(mix + "===625 && mleko.stage.last.params['ring.morph']===0.75")
    assert js("mleko.stage.last.params['ring.scatter']") == 0.875
    report['manualFader'] = js(mix) / 1000
    report['morph'] = js("mleko.stage.last.params['ring.morph']")
    report['scatter'] = js("mleko.stage.last.params['ring.scatter']")
    send(bundle(message('/port/a/bass', 0.25), message('/port/b/drums', 0.5)))
    wait("mleko.plan.stems[2].gain===0.25 && mleko.plan.stems[5].gain===0.5")
    report['stemGains'] = js("({aBass:mleko.plan.stems[2].gain,bDrums:mleko.plan.stems[5].gain})")

    # A second positive value without a release must not toggle the decks.
    send(message('/port/play', True))
    wait("[0,1].every(i=>mleko.transport.state(i).playing)")
    send(bundle(message('/port/play', 1), message('/port/mix', 0.375)))
    wait(mix + '===375')
    wait('mleko.performance.read().meter.momentary > -90')
    assert js("[0,1].every(i=>mleko.transport.state(i).playing)")
    report['heldTriggerIgnored'] = True
    report['meterLUFS'] = js("mleko.performance.read().meter.momentary")
    send(bundle(message('/port/play', False), message('/port/play', 1), message('/port/play', 0)))
    wait("[0,1].every(i=>!mleko.transport.state(i).playing)")
    report['transport'] = js('mleko.transport.stats')
    assert report['transport']['misses'] == report['transport']['lateStarts'] == 0
    print('UDP fader, visual overrides, stem gains and play/pause verified', flush=True)

    # Reassert the visual overrides before checking release. The paused
    # score's cue and harmonic envelopes must recover when the input closes.
    send(bundle(message('/port/scatter', 0.75), message('/port/morph', 0.5)))
    wait("mleko.stage.last.params['ring.scatter']===0.75 && mleko.stage.last.params['ring.morph']===0.5")
    toggle()
    wait('!mleko.port.read().io.connected && !mleko.port.read().io.ready')
    leave()
    wait("mleko.stage.last.params['ring.morph']===0 && mleko.stage.last.params['ring.scatter']===0")
    report['releasedVisuals'] = True
    stopped = js(mix)
    send(message('/port/mix', 0.125))
    page.wait_for_timeout(175)
    assert js(mix) == stopped
    report['disconnected'] = True
    assert not report['errors'] and not report['requests'], report

out = root / 'evidence'
out.mkdir(exist_ok=True)
(out / 'conductor-port-osc.json').write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')
print('OSC input disconnected cleanly', flush=True)
