"""Connect and remove cross-deck signals and section cues in the checked draft."""
from pathlib import Path
import hashlib,json,shutil
from playwright.sync_api import expect,sync_playwright

root=Path(__file__).resolve().parents[1]
e=root/'evidence'
e.mkdir(exist_ok=True)
player=(root/'dist/Carbon-Conductor.html').read_bytes()
score=(root/'Conductor.mleko').read_text()
result=dict(playerSHA256=hashlib.sha256(player).hexdigest(),errors=[],requests=[],widths=[])
with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    p=browser.new_page(offline=True,has_touch=True,reduced_motion='reduce',viewport=dict(width=1512,height=982))
    result['chromium']=browser.version
    p.on('request',lambda r:result['requests'].append(r.url[:70]))
    p.on('pageerror',lambda err:result['errors'].append(str(err.stack or err)))
    p.set_default_timeout(16000)
    p.set_content(player.decode())
    p.wait_for_function("""()=>document.body.classList.contains('withHardware')&&window.mleko&&
        !mleko.busy&&[0,1].every(i=>mleko.deck(i)?.separated)""")
    code=p.locator('#ce-code')
    def key(name):return p.locator(f'[data-patch-key="{name}"] .hw button')
    def jack(name):return p.locator(f'[data-jack="{name}"]')
    def knob(name):return p.locator(f'[data-patch-knob="{name}"] [role=slider]')
    def expect_draft(expected):
        expect(code).to_have_value(expected)
        assert p.evaluate('mleko.source')==score
        expect(p.locator('#ce-apply')).to_be_enabled()
    def shot(name):
        p.mouse.move(0,0)
        p.wait_for_timeout(140)
        p.screenshot(path=str(e/('ConductorPatch'+name+'.png')))
    p.click('#edit')
    p.click('.ce-tabs [data-view=patch]')
    expect(key('from-0')).to_have_attribute('aria-pressed','true')
    expect(knob('depth')).to_have_attribute('aria-valuenow','0.42')
    shot('Signals')
    jack('energy').press('Enter')
    jack('energy').press('ArrowRight')
    expect(jack('duck')).to_be_focused()
    jack('duck').press('Escape')
    expect(jack('energy')).to_have_attribute('aria-pressed','false')
    box=knob('depth').bounding_box()
    x=box['x']+box['width']/2
    y=box['y']+box['height']/2
    p.mouse.move(x,y)
    p.mouse.down()
    p.mouse.move(x,y-46,steps=7)
    assert code.input_value()==score
    p.mouse.up()
    assert code.input_value()!=score
    p.click('#ce-undo')
    expect_draft(score)
    jack('energy').drag_to(jack('echo'))
    first=score.replace('dawn.air, delay:', 'dawn.energy, delay:')
    expect_draft(first)
    knob('delay').press('ArrowUp')
    first=first.replace('dawn.energy, delay: 0.5beat','dawn.energy, delay: 0.625beat')
    expect_draft(first)
    # Cancel a cable drag outside either bank. No history or source changes.
    jack('air').hover()
    p.mouse.down()
    p.mouse.move(12,12,steps=9)
    p.mouse.up()
    expect_draft(first)
    jack('duck').drag_to(jack('hit'))
    first=first.replace('by: dawn.bass, depth:', 'by: dawn.hit, depth:')
    expect_draft(first)
    key('remove').click()
    trimmed=first.replace('    duck(dusk, by: dawn.hit, depth: 0.42)\n','')
    expect_draft(trimmed)
    expect(key('remove')).to_be_disabled()
    jack('bass').press('Enter')
    jack('duck').press('Space')
    linked=trimmed.replace('dawn.energy, delay: 0.625beat, send: 0.32)',
        'dawn.energy, delay: 0.625beat, send: 0.32)\n    duck(dusk, by: dawn.bass, depth: 0.35)')
    expect_draft(linked)
    p.click('#ce-undo')
    expect_draft(trimmed)
    p.click('#ce-redo')
    expect_draft(linked)
    key('from-1').click()
    jack('echo').click()
    key('remove').press('Space')
    assert 'echo(dawn' not in code.input_value()
    jack('bass').tap()
    jack('echo').tap()
    assert 'echo(dawn, by: dusk.bass, delay: 0.5beat, send: 0.3)' in code.input_value()
    for width in (1512,1024,836,835,540,390,320):
        p.set_viewport_size(dict(width=width,height=844 if width<836 else 982))
        p.wait_for_timeout(80)
        assert p.locator('#ce-patch').evaluate("""e=>e.scrollWidth<=e.clientWidth+1&&
          e.querySelector('.patchCables').clientWidth>45&&
          [...e.querySelectorAll('button')].filter(b=>b.offsetWidth).every(b=>b.offsetWidth>=36&&b.offsetHeight>=30)"""),width
        result['widths'].append(width)
        if width==390:shot('Phone')
    p.set_viewport_size(dict(width=1512,height=982))
    code.fill(score)
    key('1-flow').click()
    assert code.input_value().count('on dusk.flow')==1
    key('mix').click()
    assert 'flash: 0, mix: 0.5' in code.input_value()
    knob('mix').press('ArrowUp')
    assert 'flash: 0, mix: 0.52' in code.input_value()
    key('mix').click()
    assert 'mix: 0.52' not in code.input_value()
    key('remove').click()
    expect_draft(score)
    # Namespacing and multiline comments must survive insertion and edits.
    named=score.replace('dawn','transition').replace('dusk','blue').replace(
        'flash: 0.12, mix: 0.15','flash: 0.12, # keep this mix note\n      mix: 0.15')
    code.fill(named)
    key('1-breakdown').click()
    key('mix').click()
    assert '# keep this mix note' in code.input_value()
    assert 'mix: 0.15' not in code.input_value()
    key('0-drop').click()
    knob('flash').press('ArrowDown')
    assert 'on transition.drop { pull: 0.92, scatter: 0.76, flash: 0.92 }' in code.input_value()
    code.fill(score)
    key('1-breakdown').tap()
    shot('Reactions')
    p.fill('#ce-patch-flash','0.625')
    p.press('#ce-patch-flash','Enter')
    final=score.replace('flash: 0.12, mix:', 'flash: 0.625, mix:')
    expect_draft(final)
    key('from-0').click()
    jack('hit').tap()
    jack('duck').tap()
    final=final.replace('by: dawn.bass, depth:', 'by: dawn.hit, depth:')
    expect_draft(final)
    code.fill(final.replace('by: dawn.hit, depth:', 'by: dusk.hit, depth:'))
    expect(p.locator('#ce-apply')).to_be_disabled()
    expect(jack('hit')).to_be_disabled()
    p.click('#ce-undo')
    expect_draft(final)
    p.click('#ce-apply')
    assert p.evaluate('mleko.source')==final
    result['route']=p.evaluate("mleko.plan.routes.find(r=>r.by===0&&r.kind==='duck')")
    result['reaction']=p.evaluate("mleko.plan.reactions.find(r=>r.deck===1&&r.section==='breakdown')")
    assert result['route']==dict(kind='duck',target=1,by=0,signal='hit',depth=.42)
    assert result['reaction']==dict(deck=1,section='breakdown',pull=.28,scatter=.8,flash=.625,mix=.15)
    assert not result['errors'] and not result['requests'],result
(e/'conductor-patch.json').write_text(json.dumps(result,indent=2)+'\n')
print(result)
