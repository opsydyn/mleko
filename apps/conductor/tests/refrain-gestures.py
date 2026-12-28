"""Offline Refrain transport check. Observe scheduled Web Audio calls, never PCM."""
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
    page = browser.new_page(offline=True, viewport={'width': 1300, 'height': 990},
                            accept_downloads=True)
    page.set_default_timeout(120000)
    expect.set_options(timeout=30000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url[:100])
            if r.url.startswith(('http:', 'https:')) else None)
    page.set_content((root / 'dist/Refrain.html').read_text())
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

    def log():
        return pick('takeStudio').evaluate('()=>window.gestures')

    click('grooves')
    click('takeOpen')
    click('play')
    expect(pick('takeRecall')).to_have_attribute('aria-pressed', 'true')
    click('play')
    expect(pick('usePearls')).to_have_attribute('aria-pressed', 'true')
    phrases = page.evaluate('()=>mleko.engine.refrains()')
    first = phrases[0]
    report['phrase'] = first
    seek(first['sourceStart'] + 0.1)
    pick('takeStudio').evaluate("""() => {
      const start = AudioBufferSourceNode.prototype.start;
      window.gestures = [];
      AudioBufferSourceNode.prototype.start = function(at,offset,duration) {
        if (this.loop) window.gestureOrigin = at - offset;
        else if (duration != null) {
          const grid = window.parent.mleko.engine.styleTimeline();
          window.gestures.push({offset,beat:grid.beatAt(at - window.gestureOrigin)});
        }
        return start.apply(this, arguments);
      };
    }""")
    # Keep recording until the same phrase returns. Automatic gestures must
    # never feed back into the take, including its portable representation.
    click('takeRecord')
    expect(pick('takeRecord')).to_have_attribute('aria-pressed', 'true')
    page.keyboard.press('2')
    page.wait_for_timeout(340)
    frame.locator('button.point').nth(3).dispatch_event('pointerdown', {
        'pointerType': 'pen', 'pressure': 0.62, 'button': 0})
    expect(pick('takeRecallStatus')).to_have_attribute('data-hits', '2')
    expect(pick('takeRecord')).to_have_attribute('aria-pressed', 'true')
    expect(pick('takeLane').locator('button')).to_have_count(2)
    if os.getenv('RECALL_SCREENSHOT'):
        page.screenshot(path=os.environ['RECALL_SCREENSHOT'])
    click('takeRecord')
    click('play')
    live = log()
    report['recordAndRecall'] = live
    assert len(live) == 4, live
    for recorded, recalled in zip(live, live[2:]):
        assert recorded['offset'] == recalled['offset']
        assert abs(recalled['beat'] - first['at'] - recorded['beat'] + first['from']) < 0.125
    with page.expect_download() as save:
        click('takeWrite')
    body = save.value.path().read_bytes()
    take = json.loads(body)
    assert set(take) == {'format', 'version', 'events'}
    assert all(set(e) == {'key', 'beat', 'pressure'} for e in take['events'])
    assert [e['key'] for e in take['events']] == [2, 4]
    assert take['events'][1]['pressure'] == 0.62
    report['portable'] = take
    # A portable take is unbound until explicitly linked to this file.
    pick('takeFile').set_input_files({'name': 'Opened.take.json',
                                      'mimeType': 'application/json', 'buffer': body})
    expect(pick('takeStatus')).to_contain_text('Opened 2 taps')
    expect(pick('takeRecall')).to_have_attribute('aria-pressed', 'false')
    pick('takeRecallSource').select_option(str(first['from']))
    expect(pick('takeRecall')).to_have_attribute('aria-pressed', 'true')
    seek(first['start'] - 0.7)
    click('play')
    expect(pick('takeRecallStatus')).to_have_attribute('data-hits', '2')
    click('play')
    manual = log()[4:]
    report['relinked'] = manual
    assert len(manual) == 2, manual
    for tap, scheduled in zip(take['events'], manual):
        assert abs(scheduled['beat'] - first['at'] - tap['beat']) < 0.125
    # Jump over a return while playing. No catch-up, then disable recall and
    # traverse the same phrase again. No scheduled voices should leak through.
    seek(first['start'] - 3)
    click('play')
    seek(first['end'] + 0.1)
    page.wait_for_timeout(200)
    click('takeRecall')
    expect(pick('takeRecall')).to_have_attribute('aria-pressed', 'false')
    seek(first['start'] - 0.2)
    page.wait_for_timeout(1300)
    click('play')
    assert log() == live + manual
    click('takeRecall')
    # Reload exactly the same bytes as a new recording. Even Undo may restore
    # only the gestures, never the source binding from a different transport.
    pick('audioFile').set_input_files({'name': 'Reopened.mp3', 'mimeType': 'audio/mpeg',
                                      'buffer': (root/'assets/loop.mp3').read_bytes()})
    expect(pick('track')).to_have_text('Reopened')
    expect(pick('takeRecall')).to_have_attribute('aria-pressed', 'false')
    click('takeUndo')
    expect(pick('takeRecall')).to_have_attribute('aria-pressed', 'false')
    assert log() == live + manual
    if pick('takeStudio').evaluate('()=>window.instrument.playing'):
        click('play')
    # The user can explicitly attach a portable take to the newly scanned track.
    page.wait_for_function('()=>!!mleko.modulation')
    expect(pick('usePearls')).to_have_attribute('aria-pressed', 'true')
    pick('takeFile').set_input_files({'name':'Saved.take.json','mimeType':'application/json','buffer':body})
    pick('takeRecallSource').select_option(str(first['from']))
    expect(pick('takeRecall')).to_have_attribute('aria-pressed', 'true')
    seek(first['start'] - 0.7)
    click('play')
    expect(pick('takeRecallStatus')).to_have_attribute('data-hits','2')
    click('play')
    reopened = log()[6:]
    report['freshAudio'] = reopened
    assert len(reopened)==2, reopened
    for tap, scheduled in zip(take['events'], reopened):
        assert abs(scheduled['beat'] - first['at'] - tap['beat']) < 0.125
    report['widths'] = []
    for width in [1300, 780, 390, 320]:
        page.set_viewport_size({'width': width, 'height': 980})
        page.wait_for_timeout(175)
        inside = pick('takeRefrain').evaluate("""bar =>
            !bar.hidden && [...bar.children].every(c => {
              const r = c.getBoundingClientRect();
              return r.x >= 0 && r.right <= innerWidth+1 && r.height > 0;
            })""")
        assert inside, width
        report['widths'].append(width)
    assert not errors and not requests, report
print(json.dumps(report, indent=2))
