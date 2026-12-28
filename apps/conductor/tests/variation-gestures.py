"""Observe the actual Web Audio scheduling and gain envelopes in muted Chromium."""
import json
import os
from pathlib import Path
import shutil
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
errors, requests = [], []
report = {'errors': errors, 'requests': requests}
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
) as browser:
    page = browser.new_page(offline=True, viewport={'width': 1320, 'height': 990},
                            accept_downloads=True)
    page.set_default_timeout(120000)
    expect.set_options(timeout=30000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url[:100])
            if r.url.startswith(('http:', 'https:')) else None)
    page.set_content((root / 'dist/Variations.html').read_text())
    page.wait_for_function('()=>window.mleko?.points?.length===9 && !!mleko.modulation')
    if page.locator('#modules').is_visible():
        page.locator('#moduleClose').click()
    frame = page.frame_locator('#stage')

    def pick(id):
        return frame.locator('#' + id)

    def click(id):
        pick(id).click()

    def seek(seconds):
        pick('takeStudio').evaluate('(_,t)=>window.instrument.seekSeconds(t)', seconds)

    def save():
        with page.expect_download() as downloaded:
            click('takeWrite')
        return downloaded.value.path().read_bytes()

    click('grooves')
    click('takeOpen')
    click('play')
    expect(pick('takeRecall')).to_have_attribute('aria-pressed', 'true')
    click('play')
    expect(pick('usePearls')).to_have_attribute('aria-pressed', 'true')
    matches = page.evaluate('()=>mleko.engine.refrains().filter(m=>m.from===32)')
    assert [m['evolution']['inputs']['visits'] for m in matches] == [1,2,3], matches
    assert [m['at'] for m in matches] == [40,48,56], matches
    levels = page.evaluate('()=>mleko.engine.current.refrain.gain')
    pads = page.evaluate('()=>mleko.points.map(p=>p.start)')
    # Record physical gestures, then set the second tap exactly on the offbeat.
    seek(5)
    click('takeRecord')
    expect(pick('takeRecord')).to_have_attribute('aria-pressed', 'true')
    page.keyboard.press('9')
    page.wait_for_timeout(225)
    frame.locator('button.point').nth(3).dispatch_event('pointerdown', {
        'pointerType': 'pen', 'pressure': 0.62, 'button': 0})
    expect(pick('takeLane').locator('button')).to_have_count(2)
    click('takeRecord')
    click('play')
    pick('takeSelection').select_option('1')
    pick('takeBeat').fill('0.5')
    pick('takeBeat').press('Tab')
    body = save()
    take = json.loads(body)
    assert take == {'format': 'mleko.take', 'version': 1, 'events': [
        {'key':9,'beat':0,'pressure':1}, {'key':4,'beat':0.5,'pressure':0.62}]}, take
    report['portable'] = take
    pick('takeFile').set_input_files({'name': 'Motif.take.json',
                                      'mimeType': 'application/json', 'buffer': body})
    expect(pick('takeStatus')).to_contain_text('Opened 2 taps')
    expect(pick('takeRecall')).to_have_attribute('aria-pressed', 'false')
    pick('takeRecallSource').select_option('32')
    expect(pick('takeRecall')).to_have_attribute('aria-pressed', 'true')
    expect(pick('takeRecallStatus')).to_contain_text('6 taps · 3 returns')
    seek(matches[0]['start'] - 0.85)
    # Observe the actual sampler's source offset and peak amplitude.
    # No audio or decoded samples leave the page.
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
          const grid = window.parent.mleko.engine.styleTimeline();
          const control = gains.get(this);
          window.gestures.push({offset, beat:grid.beatAt(at - window.gestureOrigin),
            peak: levels.get(control) ?? control.value});
        }
        return start.apply(this, arguments);
      };
    }""")
    click('play')
    expect(pick('takeRecallStatus')).to_have_attribute('data-hits','6')
    expect(pick('takeRecallStatus')).to_contain_text('Return 3 · Pad 4')
    if os.getenv('VARIATION_SCREENSHOT'):
        page.mouse.move(2,2)
        page.screenshot(path=os.environ['VARIATION_SCREENSHOT'])
    click('play')
    events = pick('takeStudio').evaluate('()=>window.gestures')
    assert len(events)==6, events
    observed = report['returns'] = []
    for i, match in enumerate(matches):
        variation = match['evolution']
        output = variation['outputs']
        pair = events[2*i:2*i+2]
        for tap,event in zip(take['events'],pair):
            key = int((tap['key']-1 + output['shift']) % 9) + 1
            assert abs(event['offset']-pads[key-1]) <= 1/48000, (i,tap,event,key,pads)
            event['key'] = key
            beat = match['at'] + tap['beat'] + (output['swing'] if tap['beat'] else 0)
            event['beatError'] = abs(event['beat']-beat)
            assert event['beatError'] < 0.1, (i,tap,event,beat)
            pressure = min(1,tap['pressure']*levels*(1+output['pressure']))
            assert abs(event['peak'] - 0.76*pressure) < 1e-6, (i,tap,event,pressure)
        observed.append({'sourceBeat':match['from'], 'returnBeat':match['at'],
                         'evolution':variation, 'hits':pair})
    for field in ['key','offset','peak']:
        assert len({hit[field] for hit in events[::2]})>=2, events
    assert len({round(e['beat'] % 1,3) for e in events[1::2]})>=2, events
    assert save() == body
    report.update(portableUnchanged=True, maxBeatError=max(e['beatError'] for e in events))
    # The unmodified source can still be auditioned with manual Replay.
    click('takeReplay')
    expect(pick('takeStatus')).to_have_text('Played 2 on Pearls')
    original = pick('takeStudio').evaluate('()=>window.gestures.slice(6)')
    assert len(original) == 2, original
    for hit,tap in zip(original,take['events']):
        assert abs(hit['offset'] - pads[tap['key']-1]) <= 1/48000
        assert abs(hit['peak']-0.76*tap['pressure']) < 1e-6
    report['manual'] = original
    assert not errors and not requests, report
print(json.dumps(report,indent=2))
