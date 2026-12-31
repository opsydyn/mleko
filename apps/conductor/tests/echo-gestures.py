"""Check the real sampler against Echo's alignment map in muted offline Chromium."""
import json
from math import floor
from pathlib import Path
import shutil
import subprocess
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
recording = subprocess.check_output(['node', 'tools/echo-fixture.mjs'], cwd=root)
errors, requests = [], []
report = {'errors': errors, 'requests': requests}
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
) as browser:
    page = browser.new_page(offline=True, viewport={'width': 1320, 'height': 990},
                            accept_downloads=True)
    page.set_default_timeout(120000)
    expect.set_options(timeout=60000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url[:100])
            if r.url.startswith(('http:', 'https:')) else None)
    page.set_content((root / 'dist/Echo.html').read_text())
    ready = '()=>window.mleko?.points?.length===9 && !!mleko.modulation'
    page.wait_for_function(ready)
    frame = page.frame_locator('#stage')

    def pick(name):
        return frame.locator('#' + name)

    def click(name):
        pick(name).click()

    def seek(seconds):
        pick('takeStudio').evaluate('(_,t)=>window.instrument.seekSeconds(t)', seconds)

    def save():
        with page.expect_download() as downloaded:
            click('takeWrite')
        return downloaded.value.path().read_bytes()

    # Exercise Motion's actual drop handler with a local recording. No metadata
    # about the edit is supplied to the detector or the score.
    if not page.locator('#modules').is_visible():
        page.locator('#motionOpen').click()
    expect(page.locator('#sceneWorkspace')).to_be_visible()
    handle = page.evaluate_handle("""() => {
      const el = document.createElement('input');
      el.type = 'file';
      return el;
    }""")
    handle.as_element().set_input_files(dict(name='Echo study.wav', mimeType='audio/wav',
                                              buffer=recording))
    assert handle.evaluate("""input => {
      const dt = new DataTransfer();
      dt.items.add(input.files[0]);
      return !document.getElementById('sceneWorkspace').dispatchEvent(
        new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));
    }""")
    handle.dispose()
    expect(pick('track')).to_have_text('Echo study')
    page.wait_for_function(ready)
    page.locator("#rfMatch").select_option("0")
    for side in ["Original", "Return"]:
        page.locator("#rf"+side).click()
        page.wait_for_timeout(350)
        page.screenshot(path=root/("evidence/Echo"+side+".png"))
    page.locator('#moduleClose').click()
    click('grooves')
    click('takeOpen')
    if pick('takeStudio').evaluate('()=>window.instrument.playing'):
        click('play')
    expect(pick('usePearls')).to_have_attribute('aria-pressed', 'true')
    matches = page.evaluate('()=>mleko.engine.refrains()')
    candidates = [m for m in matches if abs(m['alignment']['tempo']) > 0.08
                  and m['evolution']['outputs']['pressure'] > -1]
    assert candidates, matches
    match = max(candidates, key=lambda m: (bool(m['evolution']['outputs']['shift']),
                                           abs(m['alignment']['tempo'])))
    times, outputs = match['alignment']['times'], match['evolution']['outputs']
    assert len(times) == match['beats'] + 1 and all(a < b for a,b in zip(times, times[1:]))
    assert abs(times[0]-match['start']) < 1e-7 and abs(times[-1]-match['end']) < 1e-7
    report['match'] = match
    gain = page.evaluate('()=>mleko.engine.current.refrain.gain')
    pads = page.evaluate('()=>mleko.points.map(p=>p.start)')

    # Record a keyboard gesture and a pressure-sensitive tap, set the second
    # offset precisely and reopen the saved take to exercise manual linking.
    seek(0)
    click('takeRecord')
    expect(pick('takeRecord')).to_have_attribute('aria-pressed','true')
    page.keyboard.press('9')
    page.wait_for_timeout(225)
    frame.locator('button.point').nth(3).dispatch_event('pointerdown', {
        'pointerType': 'pen', 'pressure': 0.62, 'button': 0})
    expect(pick('takeLane').locator('button')).to_have_count(2)
    click('takeRecord')
    click('play')
    pick('takeSelection').select_option('1')
    pick('takeBeat').fill('2.5')
    pick('takeBeat').press('Tab')
    body = save()
    take = json.loads(body)
    assert take == {'format':'mleko.take', 'version':1, 'events':[
        {'key':9,'beat':0,'pressure':1}, {'key':4,'beat':2.5,'pressure':0.62}]}, take
    report['portable'] = take
    pick('takeFile').set_input_files(dict(name='Gesture.take.json',
                                          mimeType='application/json',buffer=body))
    expect(pick('takeStatus')).to_contain_text('Opened 2 taps')
    expect(pick('takeRecall')).to_have_attribute('aria-pressed','false')
    pick('takeRecallSource').select_option(str(match['from']))
    expect(pick('takeRecall')).to_have_attribute('aria-pressed','true')
    seek(match['start'] - 0.7)

    # Read only scheduling arguments. Compare the starts against real transport
    # time, independently of the application's beat conversion functions.
    pick('takeStudio').evaluate("""() => {
      const start = AudioBufferSourceNode.prototype.start;
      const connect = AudioNode.prototype.connect;
      const ramp = AudioParam.prototype.linearRampToValueAtTime;
      const levels = new WeakMap(), gains = new WeakMap();
      AudioParam.prototype.linearRampToValueAtTime = function(value, time) {
        levels.set(this, Math.max(levels.get(this) ?? 0,value));
        return ramp.apply(this, arguments);
      };
      AudioNode.prototype.connect = function(dst) {
        if(this instanceof AudioBufferSourceNode && dst instanceof GainNode)
          gains.set(this,dst.gain);
        return connect.apply(this,arguments);
      };
      window.gestures = [];
      AudioBufferSourceNode.prototype.start = function(at, offset, duration) {
        if (this.loop) window.gestureOrigin = at - offset;
        else if (duration != null) {
          const control = gains.get(this);
          window.gestures.push({offset, seconds:at-window.gestureOrigin,
            rate:this.buffer.sampleRate, peak:levels.get(control) ?? control.value});
        }
        return start.apply(this,arguments);
      };
    }""")
    page.mouse.move(2,2)
    click('play')
    page.mouse.move(2,2)
    expect(pick('takeRecallStatus')).to_have_attribute('data-hits','2', timeout=12000)
    expect(pick('takeRecallStatus')).to_contain_text('Pad 4')
    report['status'] = pick('takeRecallStatus').inner_text()
    # Snapshot the observed starts before screenshot encoding. The audio
    # clock keeps running and later returns may occur during capture.
    hits = report['hits'] = pick('takeStudio').evaluate('()=>window.gestures.slice()')
    page.screenshot(path=root / 'evidence/EchoTakes.png')
    pick('play').evaluate('button=>button.click()')
    assert len(hits) == 2, hits
    for tap,hit in zip(take['events'],hits):
        # At a half-beat, swing reaches its full signed amount. Whole beats
        # stay fixed. The sampler interpolates between the matched landmarks.
        delta = tap['beat'] + (outputs['swing'] if tap['beat'] else 0)
        i = floor(delta)
        at = times[i] + (delta-i)*(times[i+1]-times[i])
        key = int((tap['key']-1 + outputs['shift']) % 9) + 1
        level = 0.76 * min(1,tap['pressure']*gain*(1+outputs['pressure']))
        hit.update(key=key,alignedSeconds=at,timingErrorMs=1000*abs(hit['seconds']-at),
                   expectedPeak=level)
        assert hit['timingErrorMs'] < 45, hit
        assert abs(hit['offset']-pads[key-1]) <= 1/hit['rate'], (hit,pads)
        assert abs(hit['peak']-level) < 1e-6, hit
    assert save() == body
    report.update(portableUnchanged=True, browser=browser.version,
                  maxTimingErrorMs=max(hit['timingErrorMs'] for hit in hits))
    assert not errors and not requests, report
print(json.dumps(report,indent=2))
