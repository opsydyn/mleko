"""Check the hardware relay bank, source round trips, keyboard, touch and mobile layout."""
import hashlib
import json
import shutil
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
html = (root/'dist/Carbon-Relay.html').read_bytes()
demo = (root/'StemRelay.mleko').read_text()
standard = (root/'Conductor.mleko').read_text()
out = root/'evidence'
out.mkdir(exist_ok=True)
report = dict(playerSHA256=hashlib.sha256(html).hexdigest(), requests=[], errors=[], widths=[])

with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which('chromium'), args=['--mute-audio']) as browser:
    page = browser.new_page(offline=True, viewport=dict(width=1512,height=982),has_touch=True,reduced_motion='reduce')
    report['chromium'] = browser.version
    page.on('request',lambda req:report['requests'].append(req.url[:80]))
    page.on('pageerror',lambda err:report['errors'].append(str(err.stack or err)))
    page.set_content(html.decode())
    page.wait_for_function("""()=>document.body.classList.contains('withHardware') &&
        window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)""",timeout=60000)
    page.click('#edit')
    page.click('.ce-tabs [data-view=handoff]')
    code = page.locator('#ce-code')
    undo = page.locator('#ce-undo')
    def key(part):
        return page.locator('[data-console-key=handoff-relay'+part+'] button')
    def dial(name):
        return page.locator('[data-dial=handoff-relay-'+name+'] [role=slider]')
    def number(name):
        return page.locator('#ce-handoff-relay-'+name)
    def current():
        return page.evaluate('mleko.source')
    expect(code).to_have_value(demo)
    expect(undo).to_be_disabled()
    expect(key('-role-vocals')).to_have_attribute('aria-pressed','true')
    expect(number('at')).to_have_value('9')
    page.mouse.move(0,0)
    page.screenshot(path=out/'ConductorRelayEditor.png')
    # A component edit changes only the selected policy. Undo must restore
    # the exact whitespace and comments of the authored score.
    key('-mode-space').press('Space')
    changed = demo.replace('relay(vocals,  mode: auto','relay(vocals,  mode: space')
    expect(code).to_have_value(changed)
    key('-role-drums').tap()
    expect(number('at')).to_have_value('2')
    dial('at').press('ArrowRight')
    expect(number('at')).to_have_value('2.25')
    number('window').fill('1.375')
    key('-role-bass').click()
    assert 'at: 2.25beat' in code.input_value() and 'window: 1.375beat' in code.input_value()
    key('-mode-fixed').click()
    expect(number('window')).to_be_disabled()
    assert current()==demo
    for _ in range(4):
        undo.click()
    expect(code).to_have_value(demo)
    key('').click()
    expect(number('at')).to_be_hidden()
    assert 'relay(' not in code.input_value()
    undo.click()
    expect(code).to_have_value(demo)
    # Duration and all resulting beat adjustments share one undo step.
    page.fill('#ce-handoff-duration','4')
    page.locator('#ce-handoff-duration').press('Tab')
    expect(page.locator('#ce-apply')).to_be_enabled()
    assert 'duration: 4beat' in code.input_value() and 'at: 3beat' in code.input_value()
    undo.click()
    expect(code).to_have_value(demo)
    code.fill(changed)
    expect(key('-mode-space')).to_have_attribute('aria-pressed','true')
    code.evaluate("""el=>{
      const at=el.value.indexOf('impact',el.value.indexOf('relay(bass'));
      el.focus();el.setSelectionRange(at,at+6);el.dispatchEvent(new Event('keyup'));
    }""")
    expect(key('-role-bass')).to_have_attribute('aria-pressed','true')
    page.keyboard.press('Control+Space')
    expect(page.locator('#ce-choices [role=option]')).to_have_text(['auto','space','impact','blend','fixed'])
    page.keyboard.press('Escape')
    code.fill(standard)
    key('').click()
    prepared=code.input_value()
    assert prepared.count('relay(')==4 and 'counterpoint(enabled: true)' in prepared
    enable=page.locator('[data-action=ce-handoff-enabled] button')
    expect(enable).to_have_attribute('aria-pressed','false')
    enable.click()
    assert 'counterpoint(enabled: false)' in code.input_value()
    expect(enable).to_have_attribute('aria-pressed','true')
    code.fill(demo)
    key('-role-vocals').click()
    assert current()==demo
    for width in (1512,1024,836,835,510,390,360,320):
        page.set_viewport_size(dict(width=width,height=982 if width>1000 else 844))
        page.click('.ce-tabs [data-view=handoff]')
        page.wait_for_timeout(80)
        problems=page.evaluate("""()=>[...document.querySelectorAll(
          '#studio,#ce-handoff .stRack,#ce-handoff .bankRelay,#ce-handoff .bankRelay :is(.relayRow,.stDial,.stKey,.stLabel,button,button span:last-child,.bankKeys)'
          )].filter(n=>n.offsetWidth && (n.scrollWidth>n.clientWidth+2 || (n.tagName==='BUTTON' && (n.offsetWidth<24 || n.offsetHeight<24))))
          .map(n=>[n.textContent.slice(0,32),n.scrollWidth,n.clientWidth,n.offsetHeight])""")
        assert not problems,(width,problems)
        report['widths'].append(width)
        if width==390:
            page.locator('.bankRelay').evaluate("el=>el.scrollIntoView({block:'center'})")
            page.mouse.move(0,0)
            page.screenshot(path=out/'ConductorRelayPhone.png')
    key('-mode-space').tap()
    expect(code).to_have_value(changed)
    page.click('#ce-apply')
    page.wait_for_function("()=>mleko.plan.relay[0].mode==='space'")
    assert current()==changed
    report.update(undo=True, draftIsolated=True, touch=True, source=True, completion=True, applied=True)
assert not report['requests'] and not report['errors'],report
(out/'conductor-relay-editor.json').write_text(json.dumps(report,indent=2)+'\n')
print(report)
