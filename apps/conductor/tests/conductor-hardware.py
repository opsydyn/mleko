"""Exercise the actual Effect controls on the standalone Conductor page."""
from pathlib import Path
import hashlib
import json
import re
import shutil

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
html = (root / 'dist/Carbon-Conductor.html').read_bytes()
score = (root / 'Conductor.mleko').read_text()
errors, requests = [], []
report = dict(playerSHA256=hashlib.sha256(html).hexdigest(), errors=errors, requests=requests)

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    report['chromium'] = browser.version
    page = browser.new_page(offline=True, viewport=dict(width=1440, height=900))
    page.set_default_timeout(15000)
    page.on('pageerror', lambda e: errors.append(str(e.stack or e)))
    page.on('request', lambda r: requests.append(r.url[:100]) if not r.url.startswith('blob:') else None)
    page.set_content(html.decode())
    js, wait, click = page.evaluate, page.wait_for_function, page.click
    wait('''()=>document.body.classList.contains('withHardware') &&
        window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)''')
    assert js('mleko.source') == score
    js("""()=>{
      const probe=window.hwAudit={starts:0, stops:0, initial:[...document.querySelectorAll('.hw:not(.panelPart)')]};
      const proto=AudioBufferSourceNode.prototype, start=proto.start, stop=proto.stop;
      proto.start=function(...args){probe.starts++;return start.apply(this,args)};
      proto.stop=function(...args){probe.stops++;return stop.apply(this,args)};
    }""")

    master = page.locator('#level .hwKnob [role=slider]')
    fader = page.locator('.hwBalance [role=slider]')
    rows = [page.locator(f'.stemRow[data-stem="{i}"]') for i in range(8)]
    knobs = [row.locator('.hwKnob [role=slider]') for row in rows]
    mute, solo = rows[0].locator('.hwM button'), rows[0].locator('.hwS button')

    def check_value(control, value):
        expect(control).to_have_attribute('aria-valuenow', f'{value:g}')
        assert control.get_attribute('aria-valuetext')

    def check_mounts():
        expect(page.locator('.hwKnob [role=slider]')).to_have_count(9)
        expect(page.locator('.hwBalance [role=slider]')).to_have_count(1)
        expect(page.locator('.hwKey button')).to_have_count(16)
        expect(page.locator('.deckSurface [role=spinbutton]')).to_have_count(2)
        expect(page.locator('.deckSurface [role=slider]')).to_have_count(2)
        expect(page.locator('.deckSurface [role=meter]')).to_have_count(4)
        expect(page.locator('.deckSurface button')).to_have_count(10)
        assert not page.locator('.deckControls button:visible').count()
        assert js('''hwAudit.initial.filter(el=>!el.matches('.selectKey')).length===44
          && hwAudit.initial.filter(el=>el.matches('.selectKey')).length===11 && hwAudit.initial.every(el=>el.isConnected)
          && document.querySelectorAll('.hw:not(.panelPart)').length===55''')
        assert js('''[...document.querySelectorAll('#mix,#volume,.stemRow>input,.stemMute,.stemSolo')]
          .every(el=>!el.getClientRects().length)'''), 'Duplicate native controls'
        for item in [master, fader, *knobs]:
            expect(item).to_be_visible()
            assert item.get_attribute('aria-label') and item.get_attribute('tabindex') == '0'
            assert item.get_attribute('aria-orientation') == ('horizontal' if item is fader else 'vertical')
        for row in rows:
            for key in ['.hwM button', '.hwS button']:
                button = row.locator(key)
                expect(button).to_be_visible()
                expect(button).to_be_enabled()
                expect(button).to_have_attribute('aria-pressed','false')

    def apply(source):
        click('#edit')
        page.fill('#ce-code', source)
        click('#ce-apply')
        assert js('mleko.source') == source

    def drag(control, dx, dy):
        control.scroll_into_view_if_needed()
        box = control.bounding_box()
        x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+dx, y+dy, steps=5)
        page.mouse.up()

    check_mounts()
    report['mounts'] = js('hwAudit.initial.length')
    for knob in knobs:
        check_value(knob, 1)
    check_value(master, .72)
    check_value(fader, .5)
    # Key events on the focused control must not toggle playback or bypass.
    for key in ['Space','a','b','c','m']:
        master.press(key)
    assert js('mleko.source') == score
    expect(page.locator('#auto')).to_have_attribute('aria-pressed', 'true')
    master.press('ArrowDown')
    check_value(master, .7)
    master.press('Shift+ArrowUp')
    check_value(master, .702)
    assert abs(js('mleko.transport.volume') - .702) < 1e-9
    click('[data-action="mute"] button')
    check_value(master, 0)
    assert js('mleko.transport.volume') == 0
    click('[data-action="mute"] button')
    check_value(master, .702)
    report['restoredVolume'] = round(js('mleko.transport.volume'), 3)
    assert report['restoredVolume'] == .702
    # A focused physical control owns wheel motion. A 100px wheel turn
    # must have the same effect as an ordinary arrow-key adjustment.
    master.focus()
    master.hover()
    page.mouse.wheel(0, 100)
    check_value(master, .682)
    expect(page.locator('#level .hwValue')).to_have_text('68.2%')
    master.dblclick()
    check_value(master, .72)
    assert js('mleko.transport.volume') == .72

    # A real 40px downward drag on a Knob gives 20% travel. Inspect both
    # the compiled plan and exact source, including all untouched comments.
    drag(knobs[0], 0, 40)
    check_value(knobs[0], .8)
    assert js('mleko.source') == score.replace('gain: 1,', 'gain: 0.8,', 1)
    knobs[0].press('Shift+ArrowDown')
    check_value(knobs[0], .798)
    expect(rows[0].locator('.hwValue')).to_have_text('79.8%')
    assert js('mleko.plan.stems[0].gain') == .798
    assert js('mleko.source') == score.replace('gain: 1,', 'gain: 0.798,', 1)
    rows[0].locator('.stemEdit').click()
    assert page.input_value('#ce-stem-gain') == '0.798'
    page.fill('#ce-stem-gain', '0.61')
    page.press('#ce-stem-gain','Tab')
    edited = score.replace('gain: 1,', 'gain: 0.61,', 1)
    assert page.input_value('#ce-code') == edited
    click('#ce-apply')
    check_value(knobs[0], .61)
    assert js('mleko.source') == edited
    click('[data-action="stemToggle"] button')
    expect(knobs[0]).to_be_hidden()
    expect(knobs[7]).to_be_hidden()
    expect(fader).to_be_visible()
    click('[data-action="stemToggle"] button')
    check_mounts()
    check_value(knobs[0], .61)
    knobs[0].dblclick()
    check_value(knobs[0], 1)
    assert js('mleko.source') == score
    report['gain'] = dict(drag=.8, fine=.798, editor=.61, reset=1)

    # Verify the B-side binding and editor-to-device resynchronization.
    changed = score.replace('dusk.harmony, gain: 1,', 'dusk.harmony, gain: 0.47,')
    apply(changed)
    check_value(knobs[7], .47)
    knobs[7].press('End')
    check_value(knobs[7], 1)
    assert js('mleko.source') == score
    mute.click()
    expect(mute).to_have_attribute('aria-pressed', 'true')
    assert js('mleko.source') == score.replace('mute: false', 'mute: true', 1)
    mute.press('Space')
    expect(mute).to_have_attribute('aria-pressed', 'false')
    solo.press('Enter')
    expect(solo).to_have_attribute('aria-pressed', 'true')
    assert js('mleko.source') == score.replace('solo: false', 'solo: true', 1)
    solo.click()
    expect(solo).to_have_attribute('aria-pressed', 'false')
    assert js('mleko.source') == score

    # Check both fader endpoints and manual override. Resetting to the
    # centre maintains manual mode until the performer selects Auto.
    for key, value in [('Home',0), ('End',1), ('PageDown',.9), ('ArrowLeft',.88)]:
        fader.press(key)
        check_value(fader, value)
        assert js('mleko.snapshot().mix') == value
    expect(page.locator('#auto')).to_have_attribute('aria-pressed','false')
    fader.dblclick()
    check_value(fader, .5)
    drag(fader, fader.bounding_box()['width'], 0)
    check_value(fader, 1)
    expect(page.locator('#auto')).to_have_attribute('aria-pressed','false')
    click('[data-action="auto"] button')
    check_value(fader, .5)
    expect(page.locator('#auto')).to_have_attribute('aria-pressed','true')
    assert js('mleko.source') == score

    # Set a constant curve so the pickup and beat-grid alignment cannot
    # change the expected fader position when a non-stem score is loaded.
    simple = re.sub(r'(at\(\d+beat, mix: )[0-9.]+', r'\g<1>0.31', (root/'Lock.mleko').read_text())
    apply(simple)
    expect(knobs[0]).to_be_hidden()
    expect(fader).to_have_attribute('aria-label', 'Crossfader from A to B')
    check_value(fader, .31)
    report['autoMix'] = js('mleko.snapshot().mix')
    assert abs(report['autoMix'] - .31) < 1e-9
    apply(score)
    check_mounts()
    expect(fader).to_have_attribute('aria-label', 'Balance decks A and B')
    check_value(fader, .5)
    assert js('hwAudit.starts===0 && !mleko.transport.state(0).playing && !mleko.transport.state(1).playing')
    report['unintendedStarts'] = js('hwAudit.starts')

    # No AudioBufferSourceNode.stop() should occur when changing live
    # levels. New queued buffers are expected as the transport rolls ahead.
    click('[data-action="together"] button')
    wait('()=>mleko.transport.rowAt().reason==="locked" && mleko.transport.rowAt().timeA>.1')
    before = js('mleko.transport.rowAt().timeA')
    knobs[0].press('PageDown')
    check_value(knobs[0], .9)
    solo.click()
    expect(solo).to_have_attribute('aria-pressed', 'true')
    assert js('mleko.snapshot().stems.gains.slice(1,4).every(v=>v===0)')
    mute.click()
    expect(mute).to_have_attribute('aria-pressed', 'true')
    assert js('mleko.snapshot().stems.gains.slice(0,4).every(v=>v===0)')
    mute.click()
    solo.click()
    knobs[0].press('End')
    check_value(knobs[0], 1)
    fader.press('Home')
    check_value(fader, 0)
    assert js('mleko.snapshot().gainB===0')
    click('[data-action="auto"] button')
    check_value(fader, .5)
    assert js('mleko.source') == score
    report['live'] = js('''()=>({started:hwAudit.starts,stopped:hwAudit.stops,
        position:mleko.transport.rowAt().timeA,locked:mleko.transport.rowAt().reason==="locked",
        misses:mleko.transport.stats.misses})''')
    assert (report['live']['started'] > 0 and report['live']['stopped'] == 0 and
            report['live']['position'] > before and report['live']['locked'] and
            report['live']['misses'] == 0), report
    click('[data-action="together"] button')
    wait('()=>!mleko.transport.state(0).playing && !mleko.transport.state(1).playing')
    assert js('hwAudit.stops>0'), 'Pause did not exercise the queue observer'
    assert not errors and not requests, report

path = root/'evidence/conductor-hardware.json'
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
print(json.dumps(report, indent=2))
