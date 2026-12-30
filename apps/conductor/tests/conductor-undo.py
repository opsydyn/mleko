"""Rapidly alternate a routing pad and a precise edit with no delay between them."""
from pathlib import Path
import hashlib
import json
import shutil
from playwright.sync_api import expect,sync_playwright

root=Path(__file__).resolve().parents[1]
player=(root/'dist/Carbon-Conductor.html').read_bytes()
score=(root/'Conductor.mleko').read_text()
result=dict(playerSHA256=hashlib.sha256(player).hexdigest(),cycles=0,errors=[],requests=[])
with sync_playwright() as pw, pw.chromium.launch(executable_path=shutil.which('chromium'),
                                                args=['--mute-audio']) as browser:
    p=browser.new_page(offline=True,viewport=dict(width=1440,height=900))
    result['chromium']=browser.version
    p.on('pageerror',lambda e:result['errors'].append(str(e.stack or e)))
    p.on('request',lambda r:result['requests'].append(r.url[:80]))
    p.set_content(player.decode())
    p.wait_for_function('()=>window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)')
    p.click('[data-action=editRules] button')
    p.click('[data-studio-key=section-3] button')
    code=p.locator('#ce-code')
    fade=p.locator('#ce-conduct-fade')
    undo=p.locator('#ce-undo')
    for i in range(12):
        source=['other','scene'][i%2]
        first=score.replace('bass: focus','bass: '+source)
        second=first.replace('every: 2beat, fade: 0.5beat','every: 2beat, fade: 0.75beat')
        p.click(f'[data-route=conduct-bass-{6+i%2}] [role=button]')
        fade.fill('0.75')
        fade.press('Enter')
        expect(code).to_have_value(second)
        undo.click()
        expect(code).to_have_value(first)
        undo.click()
        expect(code).to_have_value(score)
        expect(undo).to_be_disabled()
        result['cycles']+=1
    assert not result['errors'] and not result['requests'] and p.evaluate('mleko.source')==score
(root/'evidence/conductor-undo.json').write_text(json.dumps(result,indent=2)+'\n')
print(result)
