"""Check the score bank selector in the packed offline instrument."""
from pathlib import Path
import hashlib
import json
import shutil
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
player = (root/'dist/Carbon-Conductor.html').read_bytes()
score = (root/'Conductor.mleko').read_text()
draft = '# Selection must keep this draft intact.\n' + score
banks = ['timeline', 'routing', 'patch', 'phrases', 'harmony', 'handoff',
         'timbre', 'stems', 'scenes', 'conduct']
report = dict(playerSHA256=hashlib.sha256(player).hexdigest(), errors=[], requests=[], widths=[])

with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which('chromium'), args=['--mute-audio']) as browser:
    report['chromium'] = browser.version
    page = browser.new_page(offline=True, has_touch=True, reduced_motion='reduce',
                            viewport=dict(width=1512, height=982))
    page.on('pageerror', lambda err:report['errors'].append(str(err.stack or err)))
    page.on('request', lambda req:report['requests'].append(req.url[:120]))
    page.set_content(player.decode())
    page.wait_for_function("""()=>document.body.classList.contains('withHardware') &&
        window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)""", timeout=60000)
    editor = page.locator('#studio')
    bar = editor.locator('.ce-tabs')
    code = editor.locator('#ce-code')

    def key(name):
        return bar.locator(f'button[data-view="{name}"], [data-view="{name}"] button')

    def selected(name):
        expect(editor).to_have_attribute('data-panel', name)
        expect(key(name)).to_be_visible()
        expect(key(name)).to_have_attribute('aria-pressed', 'true')
        expect(key(name).locator('span[data-lit]')).to_have_count(1)
        expect(bar.locator('button[aria-pressed=true]')).to_have_count(1)
        expect(bar.locator('button span[data-lit]')).to_have_count(1)
        expect(code if name == 'source' else editor.locator('#ce-'+name)).to_be_visible()

    page.click('#edit')
    expect(bar).to_have_attribute('role', 'toolbar')
    selected('timeline')
    code.fill(draft)
    for name in banks:
        key(name).click()
        selected(name)
    expect(code).to_have_value(draft)
    report['mouse'] = banks

    # Moving focus must not switch panels or commit a take before activation.
    key('timeline').click()
    key('timeline').press('ArrowRight')
    expect(key('routing')).to_be_focused()
    selected('timeline')
    page.keyboard.press('Enter')
    selected('routing')
    page.keyboard.press('ArrowLeft')
    expect(key('timeline')).to_be_focused()
    selected('routing')
    page.keyboard.press('Space')
    selected('timeline')
    page.keyboard.press('Tab')
    assert not bar.evaluate('el=>el.contains(document.activeElement)'), 'Tab trapped inside selector'
    report['keyboard'] = True

    # The phrase and harmony inspectors use the DOM click path without pointer events.
    for name in ('phrases', 'handoff', 'harmony'):
        bar.locator(f'[data-view="{name}"]').evaluate('el=>el.click()')
        selected(name)
    report['programmatic'] = True

    # A score without a lock cannot leave a previously selected Harmony key latched.
    code.fill((root/'Carbon.mleko').read_text())
    selected('routing')
    for name in banks[3:]:
        assert not key(name).is_visible() or key(name).is_disabled(), name
    page.click('#ce-undo')
    expect(code).to_have_value(draft)
    key('scenes').click()
    selected('scenes')

    for width in (1512, 1280, 1024, 960, 836, 835, 600, 510, 420, 390, 370, 360, 320):
        page.set_viewport_size(dict(width=width, height=844 if width<=835 else 940))
        page.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
        selected('scenes')
        expected = banks + (['source'] if width<=835 else [])
        visible = bar.locator('button:visible').evaluate_all(
            "buttons=>buttons.map(b=>b.closest('[data-view]').dataset.view)")
        assert sorted(visible) == sorted(expected), (width, visible)
        # A centred flex legend can overflow on the left even when scrollWidth
        # looks normal. Measure the actual text range against the cap as well.
        issues = bar.evaluate("""el=>{
            const issues=[], edge=el.getBoundingClientRect();
            for(const b of [el,el.closest('.ce-controls'),el.closest('dialog')])
                if(b.scrollWidth>b.clientWidth+1)issues.push([b.className,'overflow',b.scrollWidth,b.clientWidth]);
            for(const key of el.querySelectorAll('button')){
                const r=key.getBoundingClientRect();
                if(!r.width)continue;
                const label=key.getAttribute('aria-label'), range=document.createRange();
                range.selectNodeContents(key.querySelector('span:last-child')||key);
                if(!label||r.left<edge.left-1||r.right>edge.right+1||r.height<24||r.width<24)
                    issues.push([label,'bounds',r.toJSON()]);
                for(const text of range.getClientRects()){
                    if(text.left<r.left-1||text.right>r.right+1||text.top<r.top-1||text.bottom>r.bottom+1)
                        issues.push([label,'legend',text.toJSON(),r.toJSON()]);
                }
            }
            return issues;
        }""")
        assert not issues, (width, issues)
        report['widths'].append(width)

    for name in banks + ['source']:
        key(name).tap()
        selected(name)
    report['touch'] = banks + ['source']
    expect(code).to_have_value(draft)
    page.click('#ce-close')
    page.click('#edit')
    page.click('#ce-recover')
    selected('source')
    expect(code).to_have_value(draft)
    page.set_viewport_size(dict(width=836, height=900))
    selected('timeline')
    expect(key('source')).to_be_hidden()
    expect(code).to_have_value(draft)
    assert page.evaluate('mleko.source') == score
    report['recovered'] = True
    assert not report['errors'] and not report['requests'], report

(root/'evidence').mkdir(exist_ok=True)
(root/'evidence/conductor-selector.json').write_text(json.dumps(report, indent=2)+'\n')
print(report)
