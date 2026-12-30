"""Exercise the Patchbay guide's first patch using the real file controls."""
import hashlib
import json
import shutil
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
out = root / 'evidence'
html = (root / 'dist/Carbon-Conductor.html').read_bytes()
example = root / 'Patchbay.mleko'
score = example.read_text()
report = dict(playerSHA256=hashlib.sha256(html).hexdigest(), errors=[], requests=[])
with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which('chromium'), args=['--mute-audio']) as browser:
    p = browser.new_page(offline=True, viewport=dict(width=1512, height=982))
    report['chromium'] = browser.version
    p.on('pageerror', lambda e:report['errors'].append(str(e.stack or e)))
    p.on('request', lambda r:report['requests'].append(r.url[:90]))
    p.set_content(html.decode())
    p.wait_for_function("""()=>document.body.classList.contains('withHardware') && !mleko.busy
        && [0,1].every(i=>mleko.deck(i)?.separated)""", timeout=65000)
    original = p.evaluate('mleko.source')
    p.click('#edit')
    with p.expect_file_chooser() as chooser:
        p.click('#ce-open')
    chooser.value.set_files(example)
    code = p.locator('#ce-code')
    expect(code).to_have_value(score)
    p.click('.ce-tabs [data-view=patch]')
    audition = p.locator('[data-rehearsal=audition] button')
    audition.click()
    p.wait_for_function("""()=>mleko.audition?.timeA>.9 && mleko.auditionPlan?.title==='Patchbay'""")
    assert p.evaluate('mleko.source') == original
    expect(p.locator('#ce-monitor-art')).to_be_visible()
    p.mouse.move(1, 2)
    p.screenshot(path=str(out / 'ConductorPatchbay.png'))
    p.locator('[data-jack=bass]').drag_to(p.locator('[data-jack=duck]'))
    revised = score.replace('dawn.hit, depth:', 'dawn.bass, depth:')
    expect(code).to_have_value(revised)
    p.wait_for_function("""()=>mleko.auditionPlan.routes.some(r=>r.kind==='duck'&&r.by===0&&r.signal==='bass')""")
    assert p.evaluate('mleko.source') == original
    report['listening'] = p.evaluate('mleko.audition.stats')
    audition.click()
    p.wait_for_function('()=>!mleko.audition')
    assert p.evaluate('mleko.source') == original
    with p.expect_download() as download:
        p.click('#ce-save')
    assert download.value.path().read_bytes() == revised.encode()
    report['exportBytes'] = len(revised.encode())
    p.click('#ce-apply')
    assert p.evaluate('mleko.source') == revised
    report['applied'] = p.evaluate("""()=>{const p=mleko.plan;
        return [p.keys.length,p.routes.length,p.reactions.length]}""")
    assert report['applied'] == [6,4,4]
    assert not report['errors'] and not report['requests'], report
(out / 'conductor-example.json').write_text(json.dumps(report,indent=2)+'\n')
print(report)
