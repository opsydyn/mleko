"""Check the optional keys, draft enable switches and the compact layout."""
import hashlib
import json
from pathlib import Path
import shutil
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
score = (root/'Conductor.mleko').read_text()
player = (root/'dist/Carbon-Conductor.html').read_bytes()
result = dict(playerSHA256=hashlib.sha256(player).hexdigest(), errors=[], requests=[], drafts=[])
tabs = {'routing':'lock', 'phrases':'phrase', 'harmony':'harmony', 'handoff':'handoff',
        'timbre':'timbre', 'scenes':'scene', 'conduct':'conduct'}
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    p = browser.new_page(offline=True, viewport=dict(width=1440,height=900), reduced_motion='reduce')
    result['chromium'] = browser.version
    p.on('pageerror',lambda e: result['errors'].append(str(e.stack or e)))
    p.on('request',lambda r: result['requests'].append(r.url[:80]))
    p.set_default_timeout(14000)
    p.set_content(player.decode())
    p.wait_for_function("""()=>document.body.classList.contains('withHardware') &&
        !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)""")
    def key(name):
        return p.locator(f'[data-action="{name}"] button')
    def tab(name):
        p.click(f'.ce-tabs [data-view="{name}"]')
    code = p.locator('#ce-code')
    p.click('#edit')
    for name, which in tabs.items():
        tab(name)
        control = key(f'ce-{which}-enabled')
        expect(control).to_be_visible()
        expect(control).to_be_enabled()
        before = control.get_attribute('aria-pressed')
        assert before in ('true','false')
        control.press('Space')
        expect(control).to_have_attribute('aria-pressed', 'true' if before=='false' else 'false')
        assert code.input_value()!=score and p.evaluate('mleko.source')==score
        p.click('#ce-undo')
        expect(control).to_have_attribute('aria-pressed', before)
        expect(code).to_have_value(score)
        result['drafts'].append(name)
    p.click('#ce-close')
    for width in (320,390,940,1440):
        p.set_viewport_size(dict(width=width,height=812))
        key('timbreEdit').click()
        expect(p.locator('[data-draft-tone="transients"] [role=slider]')).to_be_visible()
        assert p.evaluate("""()=>[...document.querySelectorAll('.draftTone,#ce-timbre input[type=number]')]
           .every(el => el.getBoundingClientRect().left>=0 && el.getBoundingClientRect().right<=innerWidth+1)"""), width
        p.click('#ce-close')
    # When a preset omits Timbre it should be possible to add the rule
    # through the editor. A 256-beat cycle exercises the three-digit LCD.
    reduced = ''.join(line for line in score.splitlines(keepends=True) if 'timbre(' not in line)
    p.click('#edit')
    code.fill(reduced.replace('cycle: 16beat','cycle: 256beat'))
    p.click('#ce-apply')
    expect(p.locator('.toneModule')).to_be_hidden()
    expect(p.locator('.clockDisplay [aria-label*="of 256"]')).to_be_visible()
    p.click('#edit')
    tab('timbre')
    key('ce-timbre-enabled').click()
    p.click('#ce-apply')
    expect(key('timbreLock')).to_have_attribute('aria-pressed','true')
    assert p.locator('[data-tone] [role=slider]:visible').count()==3
    assert p.evaluate('mleko.plan.timbre.enabled && mleko.plan.cycle===256')
    assert not result['errors'] and not result['requests'], result
    result['restoredTimbre']=True
(root/'evidence').mkdir(exist_ok=True)
(root/'evidence/conductor-modes.json').write_text(json.dumps(result,indent=2)+'\n')
print(result)
