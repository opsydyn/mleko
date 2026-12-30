"""Muted offline input, gestures, exporter and Web Audio scheduling checks."""
from pathlib import Path
import json
import shutil
import sys
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
proof = root / 'evidence'
proof.mkdir(exist_ok=True)
entry = sys.argv[1] if len(sys.argv) > 1 else 'Momentum'
errors, requests = [], []
result = {'entry': entry}
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
) as browser:
    page = browser.new_page(offline=True, viewport={'width': 1460, 'height': 1040},
                            accept_downloads=True)
    expect.set_options(timeout=30000)
    page.set_default_timeout(45000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url[:100])
            if r.url.startswith(('http:', 'https:')) else None)
    page.set_content((root / ('dist/' + entry + '.html')).read_text())
    page.wait_for_function('()=>window.mleko?.points?.length===9 && !!mleko.modulation')
    if page.locator('#modules').is_visible():
        page.locator('#moduleClose').click()
    frame = page.frame_locator('#stage')
    pick = lambda id: frame.locator('#' + id)
    def click(id):
        pick(id).click()

    def file(data, name='test.take.json'):
        pick('takeFile').set_input_files({'name': name, 'mimeType': 'application/json',
                                         'buffer': data})

    def enter(id, value):
        pick(id).fill(value)
        pick(id).press('Tab')

    def save():
        with page.expect_download() as save:
            click('takeWrite')
        assert save.value.suggested_filename == 'Mleko.take.json'
        return save.value.path().read_bytes()

    click('takeOpen')
    click('takeRecord')
    expect(pick('takeRecord')).to_have_attribute('aria-pressed', 'true')
    page.keyboard.press('2')
    page.wait_for_timeout(225)
    frame.locator('button.point').nth(3).dispatch_event('pointerdown',
        {'pointerType': 'pen', 'pressure': 0.62, 'button': 0})
    page.wait_for_timeout(175)
    page.keyboard.press('7')
    click('takeRecord')
    expect(pick('takeRecord')).to_have_attribute('aria-pressed', 'false')
    click('play')
    raw = json.loads(save())
    assert [e['key'] for e in raw['events']] == [2, 4, 7], raw
    assert raw['events'][1]['pressure'] == 0.62, raw
    assert raw['events'][0]['beat'] == 0 < raw['events'][1]['beat'] < raw['events'][2]['beat']
    assert set(raw.keys()) == {'format', 'version', 'events'}
    assert all(set(e) == {'key', 'beat', 'pressure'} for e in raw['events'])
    result['captured'] = raw
    pick('takeSelection').select_option('1')
    enter('takeKey', '8')
    enter('takePressure', '72')
    click('takeDelete')
    expect(pick('takeLane').locator('button')).to_have_count(2)
    click('takeUndo')
    expect(pick('takeKey')).to_have_value('8')
    assert json.loads(save())['events'][1]['pressure'] == 0.72
    # Space the test inputs so individual onsets remain distinct on software GL.
    pick('takeSelection').select_option('2')
    enter('takeBeat', '6')
    pick('takeSelection').select_option('1')
    enter('takeBeat', '3')
    body = save()
    assert [e['beat'] for e in json.loads(body)['events']] == [0, 3, 6]
    file(json.dumps({**raw, 'path': '/private/path'}).encode())
    expect(pick('takeStatus')).to_contain_text('Could not open')
    assert save() == body
    click('takeDelete')
    file(body)
    expect(pick('takeStatus')).to_contain_text('Opened 3 taps')
    assert save() == body
    pick('takeSelection').select_option('1')
    page.mouse.move(2, 2)
    page.screenshot(path=proof/'TakesStage.png')
    result['widths'] = {}
    for w in [1460, 820, 550, 390, 320]:
        page.set_viewport_size({'width': w, 'height': 980})
        page.wait_for_timeout(230)
        area = pick('takeStudio').evaluate("""panel => {
            const box = panel.getBoundingClientRect();
            const controls = panel.querySelectorAll('button:not([hidden]),input:not([hidden]),select');
            return {left: box.left, right:box.right, width:box.width,
              inside: [...controls].every(c => {
                if(c.matches('#takeRecall,#takeRecallSource') && c.closest('#takeRefrain[hidden]'))
                  return c.getClientRects().length===0;
                const b = c.getBoundingClientRect();
                return b.x>=0 && b.right<=innerWidth+1 && b.bottom<=box.bottom && b.y>=box.y;
              })};
        }""")
        result['widths'][w] = area
        assert area['inside'], area
        if w == 390:
            page.screenshot(path=proof/'TakesPhone.png')
    page.set_viewport_size({'width': 1140, 'height': 910})
    click('grooves')
    page.wait_for_timeout(250)
    # Inspect the actual scheduling calls. No audio data crosses the boundary.
    pick('takeStudio').evaluate("""() => {
      const start = AudioBufferSourceNode.prototype.start;
      window.takeLog = [];
      AudioBufferSourceNode.prototype.start = function(at, offset, duration) {
        if (this.loop) {
          window.takeOrigin = at - offset;
          window.takeLength = this.loopEnd;
        } else if (duration != null) {
          const time = at - window.takeOrigin, span = window.takeLength;
          const grid = window.parent.mleko.engine.styleTimeline();
          const laps = Math.floor(time/span);
          const beat = grid.beatAt(time % span) + laps*(grid.beatAt(span) - grid.beatAt(0));
          window.takeLog.push({at, offset, duration, beat, lead: at-this.context.currentTime});
        }
        return start.apply(this, arguments);
      };
    }""")
    # Use the same user-supplied demo as a new, truncated file to rebuild the
    # discovery bank. The take stays unchanged across a recording swap.
    mp3 = (root/'assets/loop.mp3').read_bytes()
    pick('audioFile').set_input_files({'name': 'Local excerpt.mp3', 'mimeType': 'audio/mpeg',
                                      'buffer': mp3[:len(mp3)*3//5]})
    expect(pick('track')).to_have_text('Local excerpt')
    expect(pick('usePearls')).to_have_attribute('aria-pressed', 'true')
    assert save() == body
    expected = page.evaluate('() => [1,7,6].map(i=>mleko.points[i].start)')
    click('takeReplay')
    expect(pick('takeStatus')).to_have_text('Played 3 on Pearls')
    scheduled = pick('takeStudio').evaluate('()=>window.takeLog')
    assert len(scheduled) == 3, scheduled
    for (event, at) in zip(scheduled, expected):
        assert abs(event['offset']-at) < 1 / 48000, (scheduled, expected)
    result['scheduled'] = scheduled
    result['expectedOffsets'] = expected
    assert scheduled[0]['at'] < scheduled[1]['at'] < scheduled[2]['at']
    first_beat = round(scheduled[0]['beat'])
    result['maxBeatDeviation'] = max(abs(e['beat'] - first_beat - i*3)
                                     for i, e in enumerate(scheduled))
    assert result['maxBeatDeviation'] < 0.125, scheduled
    click('useDots')
    click('takeReplay')
    expect(pick('takeReplay')).to_have_attribute('aria-pressed', 'true')
    click('play')
    expect(pick('takeReplay')).to_have_attribute('aria-pressed', 'false')
    assert save() == body
    assert not errors and not requests, (errors, requests)
    result['errors'] = errors
    result['network'] = requests
print(json.dumps(result, indent=2))
