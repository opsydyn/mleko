"""Verify editing, Blood diagnostics and draft privacy from the actual offline file."""
import hashlib
import json
from pathlib import Path
import shutil

from playwright.sync_api import Error, expect, sync_playwright

root = Path(__file__).resolve().parents[1]
player = root/'dist/Carbon-Conductor.html'
score = (root/'Conductor.mleko').read_text()
out = root/'evidence'
out.mkdir(exist_ok=True)
result = dict(playerSHA256=hashlib.sha256(player.read_bytes()).hexdigest(), errors=[], requests=[])

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    result['chromium'] = browser.version
    context = browser.new_context(offline=True, viewport=dict(width=1512, height=982),
                                  reduced_motion='reduce')
    page = context.new_page()
    page.set_default_timeout(18000)
    page.on('pageerror', lambda e: result['errors'].append(str(e.stack or e)))
    url = player.as_uri()
    page.on('request', lambda r: result['requests'].append(r.url[:90]) if r.url != url else None)
    code = page.locator('#ce-code')
    popup = page.locator('#ce-choices')
    recover = page.locator('#ce-recovery')
    js = page.evaluate

    def load():
        global url
        try:
            page.goto(url)
            result.setdefault('origin', 'file')
        except Error as error:
            # Managed Chromium may disallow file: navigation. Exercise the same
            # player bytes on an isolated origin, entirely inside Playwright.
            if not url.startswith('file:') or 'ERR_BLOCKED_BY_ADMINISTRATOR' not in str(error):
                raise
            url = 'https://conductor.test/Carbon-Conductor.html'
            page.route(url, lambda route: route.fulfill(body=player.read_bytes(), content_type='text/html'))
            page.goto(url)
            result['origin'] = 'offline fixture (file URL blocked by browser policy)'
        page.wait_for_function("""()=>document.body.classList.contains('withHardware') &&
            window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)""")
        page.click('#edit')
        expect(code).to_have_value(score)

    def select(part, within, end=False):
        code.evaluate("""(el,[part,within,end])=>{
            const at=el.value.indexOf(part);
            const n=at+part.indexOf(within);
            if(at<0 || n<at)throw Error('Missing text in fixture');
            el.focus();
            el.setSelectionRange(n+(end?within.length:0),n+within.length);
            el.scrollTop=Math.max(0,el.value.slice(0,n).split('\\n').length-9)*parseFloat(getComputedStyle(el).lineHeight);
        }""", [part, within, end])

    def capture(name):
        page.mouse.move(0,0)
        page.screenshot(path=str(out/('Conductor'+name+'.png')))

    def stored(local=False):
        return js("""local=>{
            const storage=local?localStorage:sessionStorage;
            return Object.keys(storage).filter(k=>k.startsWith('mleko.carbon.draft.'))
                .map(k=>JSON.parse(storage.getItem(k)));
        }""", local)

    load()
    expect(recover).to_be_hidden()
    custom = score.replace('dawn','halo').replace('dusk','ember')
    code.fill(custom)
    select('bass: focus, harmony: auto', 'focus')
    page.keyboard.press('Control+Space')
    expect(popup).to_be_visible()
    choices = popup.locator('[role=option]').all_text_contents()
    assert choices == ['halo','ember','both','rest','auto','focus','other','scene'], choices
    result['choices'] = choices
    capture('Completions')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Tab')
    expect(code).to_have_value(custom.replace('bass: focus','bass: ember'))
    page.click('#ce-undo')
    expect(code).to_have_value(custom)
    # Context after a deck name must distinguish effect signals and stems.
    select('by: ember.bass, depth', 'bass')
    page.keyboard.type('a')
    expect(popup.locator('[role=option]')).to_have_text(['air'])
    page.keyboard.press('Enter')
    expect(code).to_have_value(custom.replace('by: ember.bass, depth','by: ember.air, depth'))
    select('by: ember.vocals, depth', 'vocals')
    page.keyboard.press('Control+Space')
    expect(popup.locator('[role=option]')).to_have_text(['vocals','drums','bass','harmony'])
    page.keyboard.press('Escape')
    expect(popup).to_be_hidden()
    expect(page.locator('#studio')).to_be_visible()
    select('# Set the confidence', 'the', True)
    page.keyboard.press('Control+Space')
    expect(popup).to_be_hidden()
    select('"Conductor"', 'Conductor', True)
    page.keyboard.press('Control+Space')
    expect(popup).to_be_hidden()
    # A typed rule template uses the declared deck, not the example names.
    blank = custom.replace('    # Keep a fixed arrangement','    cu\n    # Keep a fixed arrangement')
    code.fill(blank)
    select('    cu\n', 'cu', True)
    page.click('#ce-suggest')
    popup.get_by_role('option',name='cue(halo.drop, at: 16beat)').click()
    expect(code).to_have_value(blank.replace('    cu\n','    cue(halo.drop, at: 16beat)\n'))
    # Include non-ASCII text so byte offsets would point at the wrong token.
    bad = '# ♬ café 🎛\n'+custom.replace('every: 2beat','every: 32beat')
    code.fill(bad)
    expect(page.locator('#ce-save')).to_be_disabled()
    expect(page.locator('#ce-apply')).to_be_disabled()
    expect(page.locator('#ce-fault')).to_have_text('32')
    page.click('#ce-jump')
    expect(code).to_be_focused()
    assert code.evaluate("el=>el.value.slice(el.selectionStart,el.selectionEnd)") == '32'
    assert page.locator('#ce-fault').evaluate("""el=>{
        const a=el.getBoundingClientRect(),b=document.querySelector('#ce-code').getBoundingClientRect();
        return a.top>b.top && a.bottom<b.bottom && a.left>=b.left && a.right<=b.right;
    }""")
    result['diagnostic'] = page.inner_text('#ce-message')
    capture('Diagnostic')
    assert js('mleko.source') == score
    assert not stored(True)
    assert stored()[0]['text'] == bad
    load()
    expect(recover).to_be_visible()
    assert stored()[0]['text'] == bad
    page.set_viewport_size(dict(width=320, height=812))
    page.click('#ce-recover')
    expect(code).to_be_visible()
    expect(code).to_have_value(bad)
    assert js("document.getElementById('studio').scrollWidth<=innerWidth")
    page.set_viewport_size(dict(width=1512, height=982))
    code.press('F8')
    page.keyboard.type('3')
    good = bad.replace('32beat, fade:', '3beat, fade:')
    expect(code).to_have_value(good)
    expect(page.locator('#ce-apply')).to_be_enabled()
    expect(page.locator('#ce-fault')).to_have_count(0)
    page.check('#ce-retain')
    assert stored(True)[0]['text'] == good and not stored()
    assert set(stored(True)[0]) == {'time','text'}
    load()
    expect(recover).to_be_visible()
    # Viewing a pending backup and closing the editor must leave it intact.
    page.click('#ce-close')
    page.click('#edit')
    assert stored(True)[0]['text'] == good
    page.click('#ce-discard')
    assert not stored(True) and not stored()
    expect(code).to_have_value(score)
    code.fill(good)
    page.click('#ce-apply')
    assert js('mleko.source') == good and not stored() and not stored(True)
    result.update(reload=True, keepOnDevice=True, discard=True, applied=True)
    assert not result['errors'] and not result['requests'], result

(out/'conductor-assist.json').write_text(json.dumps(result,indent=2)+'\n')
print(result)
