"""Exercise front-panel interlocks, score edits and live Timbre switching."""
import hashlib
import json
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
player = (root / 'dist/Carbon-Conductor.html').read_bytes()
score = (root / 'Conductor.mleko').read_text()
report = dict(playerSHA256=hashlib.sha256(player).hexdigest(), requests=[], errors=[])
defaults = dict(formants=.85, bass=.9, transients=.8)

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    report['chromium'] = browser.version
    page = browser.new_page(offline=True, viewport=dict(width=1512, height=982),
                            reduced_motion='reduce')
    page.set_default_timeout(18000)
    page.on('pageerror', lambda e: report['errors'].append(str(e.stack or e)))
    page.on('request', lambda r: report['requests'].append(r.url[:100]))
    page.set_content(player.decode())
    js, wait = page.evaluate, page.wait_for_function
    wait("""()=>document.body.classList.contains('withHardware') && window.mleko &&
        !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)""")
    assert js('mleko.source') == score
    js("""()=>{
        window.t=mleko.transport;
        window.probe={starts:0,stops:0};
        const proto=AudioBufferSourceNode.prototype, start=proto.start, stop=proto.stop;
        proto.start=function(...args){probe.starts++;return start.apply(this,args)};
        proto.stop=function(...args){probe.stops++;return stop.apply(this,args)};
    }""")

    def key(name):
        return page.locator(f'[data-action="{name}"] button')

    def dial(name):
        return page.locator(f'[data-tone="{name}"] [role=slider]')

    def press_state(name, on, enabled=True):
        item = key(name)
        expect(item).to_be_visible()
        expect(item).to_have_attribute('aria-pressed', str(on).lower())
        if enabled:
            expect(item).to_be_enabled()
        else:
            expect(item).to_be_disabled()

    def level(name, amount):
        knob = dial(name)
        expect(knob).to_be_visible()
        expect(knob).to_have_attribute('aria-valuenow', f'{amount:g}')
        assert knob.get_attribute('aria-label') and knob.get_attribute('aria-valuetext')
        wait('([k,x])=>Math.abs(mleko.plan.timbre[k]-x)<1e-6', arg=[name, amount])

    def shortcut(letter):
        # A focused control owns the keyboard. Use the instrument shortcut
        # only after leaving its control and while the editor is closed.
        js('document.activeElement.blur()')
        page.keyboard.press(letter)

    locks = dict(beatLock='l', phraseLock='p', keyLock='k', timbreLock='t', sceneLock='c')
    expect(key('sceneMap')).to_be_enabled()
    expect(page.locator('#performancePanel')).to_have_attribute('data-sync','armed')
    report['panelControls'] = page.locator('.panelPart:visible').count()
    assert report['panelControls'] == 15, report
    for name in locks:
        press_state(name, True)
        assert key(name).get_attribute('aria-label')
        expect(page.locator('#'+name)).to_be_hidden()
    for name, initial in defaults.items():
        level(name, initial)

    # An unavailable function retains the user's armed score setting.
    key('beatLock').click()
    press_state('beatLock', False)
    for name in ('phraseLock', 'keyLock', 'timbreLock'):
        press_state(name, False, False)
    press_state('sceneLock', True)
    beat_off = score.replace('offset: 0beat, enabled: true', 'offset: 0beat, enabled: false')
    assert js('mleko.source') == beat_off
    for letter in 'pkt':
        shortcut(letter)
    assert js('mleko.source') == beat_off
    shortcut('l')
    for name in locks:
        press_state(name, True)
    shortcut('k')
    press_state('keyLock', False)
    press_state('timbreLock', False, False)
    press_state('phraseLock', True)
    assert js('!mleko.plan.harmony.enabled && mleko.plan.timbre.enabled')
    key('keyLock').press('Enter')
    press_state('timbreLock', True)
    shortcut('p')
    press_state('phraseLock', False)
    assert js('!mleko.plan.phrase.enabled')
    key('phraseLock').press('Space')
    press_state('phraseLock', True)
    assert js('mleko.source') == score
    report['interlocks'] = ['beat', 'phrase', 'key', 'timbre']

    # Compare the whole score byte for byte, including all comments. The
    # three settings remain editable during a bypass without re-enabling it.
    key('timbreLock').click()
    press_state('timbreLock', False)
    bypass = score.replace('transients: 0.8, enabled: true','transients: 0.8, enabled: false')
    assert js('mleko.source') == bypass
    for name, initial in defaults.items():
        dial(name).press('ArrowDown')
        level(name, initial-.02)
        dial(name).press('Shift+ArrowUp')
        fine = round(initial-.018, 3)
        level(name, fine)
        assert js('mleko.source') == bypass.replace(f'{name}: {initial}', f'{name}: {fine}', 1)
        assert js('!mleko.plan.timbre.enabled')
        dial(name).dblclick()
        level(name, initial)
        assert js('mleko.source') == bypass
    shortcut('t')
    press_state('timbreLock', True)
    assert js('mleko.source') == score
    report['resets'] = defaults

    # Edit from the panel, edit the draft with the numeric control, and
    # return through the text editor to the original performance.
    dial('formants').press('Shift+ArrowDown')
    level('formants', .848)
    panel_edit = score.replace('formants: 0.85', 'formants: 0.848')
    key('timbreEdit').click()
    expect(page.locator('#ce-timbre')).to_be_visible()
    expect(page.locator('#ce-timbre-formants')).to_have_value('0.848')
    expect(page.locator('#ce-code')).to_have_value(panel_edit)
    field = page.locator('#ce-timbre-transients')
    bass = page.locator('[data-draft-tone="bass"] [role=slider]')
    bass.press('ArrowDown')
    expect(page.locator('#ce-timbre-bass')).to_have_value('0.88')
    expect(page.locator('#ce-code')).to_have_value(panel_edit.replace('bass: 0.9','bass: 0.88',1))
    assert js('mleko.source') == panel_edit
    bass.dblclick()
    expect(page.locator('#ce-timbre-bass')).to_have_value('0.9')
    field.fill('0.731')
    field.press('Shift+Tab')
    expect(page.locator('[data-draft-tone="transients"] [role=slider]')).to_have_attribute('aria-valuenow', '0.731')
    page.mouse.move(1,1)
    page.wait_for_timeout(180)
    page.screenshot(path=str(root/'evidence/ConductorTimbre.png'),full_page=True)
    draft = panel_edit.replace('transients: 0.8','transients: 0.731')
    expect(page.locator('#ce-code')).to_have_value(draft)
    assert js('mleko.source') == panel_edit
    page.click('#ce-apply')
    level('formants',.848)
    level('transients',.731)
    assert js('mleko.source') == draft
    report['editor'] = js('mleko.plan.timbre')
    page.click('#edit')
    page.fill('#ce-code', score)
    page.click('#ce-apply')
    for name, initial in defaults.items():
        level(name, initial)
    assert js('mleko.source') == score
    assert js('probe.starts===0 && !t.state(0).playing && !t.state(1).playing')

    key('together').click()
    wait('()=>t.rowAt().reason==="locked" && t.state(0).time>.15 && t.stats.queued>0')
    expect(page.locator('#performancePanel')).to_have_attribute('data-sync','locked')
    before = js('t.state(0).time')
    # Bypass is a ramp on the correction bus. Changing scenes changes gain
    # automation. Neither operation should cancel scheduled PCM.
    key('timbreLock').click()
    press_state('timbreLock', False)
    shortcut('t')
    press_state('timbreLock', True)
    key('sceneLock').click()
    press_state('sceneLock', False)
    expect(page.locator('#sceneGrid')).to_be_visible()
    assert js('!mleko.plan.conduct.enabled')
    shortcut('c')
    press_state('sceneLock', True)
    expect(page.locator('#partChoices')).to_be_visible()
    assert js('mleko.source') == score
    report['switches'] = js('({...probe,locked:t.rowAt().reason==="locked",...t.stats})')
    assert report['switches']['starts'] > 0 and report['switches']['stops'] == 0
    assert report['switches']['locked'] and report['switches']['queued'] > 0

    # A new strength is a DSP change. The replacement queue must keep
    # advancing in lock and a subsequent bypass must use the new setting.
    dial('bass').press('Shift+ArrowDown')
    level('bass',.898)
    key('timbreLock').click()
    press_state('timbreLock', False)
    assert js('mleko.source') == bypass.replace('bass: 0.9','bass: 0.898',1)
    key('timbreLock').click()
    dial('bass').dblclick()
    level('bass',.9)
    wait('x=>t.state(0).time>x && t.rowAt().reason==="locked" && t.stats.queued>0',arg=before)
    assert js('mleko.source') == score
    report['live'] = js('({...probe,locked:t.rowAt().reason==="locked",...t.stats})')
    key('together').click()
    wait('()=>!t.state(0).playing && !t.state(1).playing && !t.stats.queued')
    report['paused'] = js('t.stats')
    assert not report['paused']['misses'] and js('probe.stops>0')
    assert not report['errors'] and not report['requests'],report

out = root / 'evidence/conductor-panel.json'
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
print(json.dumps(report,allow_nan=False))
