"""Drive scene transformations, audition and sidechain cables on the offline build."""
import hashlib
import json
from pathlib import Path
import shutil
from playwright.sync_api import expect, sync_playwright

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
evidence.mkdir(exist_ok=True)
player=(root/'dist/Carbon-Conductor.html').read_bytes()
score=(root/'Conductor.mleko').read_text()
data=dict(playerSHA256=hashlib.sha256(player).hexdigest(),errors=[],requests=[])
with sync_playwright() as pw, pw.chromium.launch(executable_path=shutil.which('chromium'),
                                                args=['--mute-audio']) as browser:
    p=browser.new_page(offline=True,viewport=dict(width=1512,height=982),has_touch=True,reduced_motion='reduce')
    data['chromium']=browser.version
    p.on('pageerror',lambda e:data['errors'].append(str(e.stack or e)))
    p.on('request',lambda r:data['requests'].append(r.url[:120]))
    p.set_default_timeout(14000)
    p.set_content(player.decode())
    p.wait_for_function('()=>window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)')
    code=p.locator('#ce-code')
    def button(name):
        return p.locator(f'[data-studio-key="{name}"] button')
    def socket(name):
        return p.locator(f'[data-port="sc-{name}"]')
    def tab(mode):
        p.click(f'.ce-tabs [data-view="{mode}"]')
    def shot(name):
        p.mouse.move(0,0)
        p.wait_for_timeout(250)
        p.screenshot(path=str(evidence/f'Conductor{name}.png'))
    def checked(text):
        expect(code).to_have_value(text)
        expect(p.locator('#ce-apply')).to_be_enabled()
        assert p.evaluate('mleko.source')==score
    def undo(text):
        p.click('#ce-undo')
        checked(text)
    p.click('#edit')
    tab('scenes')
    expect(button('scene-left')).to_be_disabled()
    expect(button('scene-paste')).to_be_disabled()
    button('scene-1').click()
    button('scene-copy').click()
    button('scene-2').click()
    button('scene-paste').click()
    changed=score.replace('scene(8beat, fade: 0.5beat, vocals: dusk, drums: dawn, bass: dusk, harmony: dawn)',
                          'scene(8beat, fade: 1beat, vocals: dawn, drums: both, bass: dusk, harmony: rest)')
    checked(changed)
    undo(score)
    button('scene-1').click()
    button('scene-duplicate').press('Enter')
    last='    scene(12beat, fade: 1beat, vocals: rest, drums: dusk, bass: dawn, harmony: both)'
    duplicate=score.replace('cycle: 16beat','cycle: 20beat').replace(last,last+'\n'+
        '    scene(16beat, fade: 1beat, vocals: dawn, drums: both, bass: dusk, harmony: rest)')
    checked(duplicate)
    expect(button('scene-right')).to_be_disabled()
    undo(score)
    # Unequal spans, exact decimal start, custom comments retained.
    unusual=score.replace('scene(4beat,','scene(4.12345678beat,').replace('harmony: rest)','harmony: rest)  # A note')
    code.fill(unusual)
    button('scene-1').click()
    button('scene-left').click()
    moved=unusual.replace('scene(0beat, fade: 0.5beat, vocals: dawn, drums: dusk, bass: dawn, harmony: dusk)',
        'scene(0beat, fade: 1beat, vocals: dawn, drums: both, bass: dusk, harmony: rest)').replace(
        'scene(4.12345678beat, fade: 1beat, vocals: dawn, drums: both, bass: dusk, harmony: rest)',
        'scene(3.87654322beat, fade: 0.5beat, vocals: dawn, drums: dusk, bass: dawn, harmony: dusk)')
    checked(moved)
    button('scene-right').click()
    checked(unusual)
    code.fill(score)
    button('scene-1').click()
    button('scene-audition').click()
    expect(button('scene-audition')).to_have_attribute('aria-pressed','true',timeout=20000)
    expect(code).to_have_value(score)
    p.wait_for_function('()=>mleko.audition?.playing && mleko.audition.timeA>.12')
    assert p.evaluate('''()=>mleko.plan.conduct.enabled && !mleko.auditionPlan.conduct.enabled &&
        mleko.auditionPlan.counterpoint.scenes.every(s=>s.fade===0 && s.sources.join()==='0,2,1,3')''')
    data['audition']=p.evaluate('mleko.auditionPlan.counterpoint.scenes[0].sources')
    shot('SceneTools')
    button('scene-audition').click()
    expect(button('scene-audition')).to_have_attribute('aria-pressed','false')
    p.wait_for_function('()=>!mleko.auditionPlan && !mleko.audition')
    checked(score)
    data['sceneEdits']=4
    tab('stems')
    expect(socket('in-7')).to_have_attribute('data-plugs','1')
    expect(socket('in-2')).to_have_attribute('data-plugs','0')
    socket('out-4').click()
    socket('in-2').click()
    routed=score.replace(
        'sidechain(dawn.harmony, by: dusk.vocals, depth: 0.35)',
        'sidechain(dawn.harmony, by: dusk.vocals, depth: 0.35)\n    sidechain(dawn.bass, by: dusk.vocals, depth: 0.35)')
    checked(routed)
    expect(socket('out-4')).to_have_attribute('data-plugs','2')
    socket('in-2').press('Delete')
    checked(score)
    undo(routed)
    socket('out-4').press('Enter')
    socket('in-2').press('Space')
    checked(score)
    socket('out-4').click()
    socket('in-4').click()
    checked(score)
    socket('out-4').press('Enter')
    socket('out-4').press('Escape')
    expect(p.locator('#studio')).to_be_visible()
    socket('out-4').drag_to(socket('in-2'))
    checked(routed)
    expect(p.locator('.scBoard [data-part=cables] path').first).to_be_attached()
    shot('Sidechains')
    undo(score)
    data['connections']=3
    data['widths']=[]
    for w in [1280,1024,836,835,460,390,320]:
        p.set_viewport_size(dict(width=w,height=854))
        for bank in ['scenes','stems']:
            tab(bank)
            p.wait_for_timeout(45)
            assert p.evaluate("""()=>[...document.querySelectorAll('.scBoard,.scTools,.scSockets')]
                .every(el=>!el.clientWidth||el.scrollWidth<=el.clientWidth+1)"""),(w,bank)
        # The socket rings and plugs are nested spans too. A broad legend
        # selector could displace their artwork below a working hit target.
        assert p.evaluate('''()=>[...document.querySelectorAll('.scBoard .scSocket span')].every(el=>{
            const r=el.getBoundingClientRect(),board=el.closest('.scBoard').getBoundingClientRect();
            return !r.height || r.bottom<=board.bottom;
        })'''),w
        data['widths'].append(w)
    socket('out-4').tap()
    socket('in-2').tap()
    checked(routed)
    p.locator('.scBoard').evaluate("el=>el.scrollIntoView({block:'center'})")
    shot('SidechainsPhone')
    p.click('#ce-close')
    p.click('#edit')
    tab('scenes')
    expect(button('scene-paste')).to_be_disabled()
    checked(score)
    assert not data['requests'] and not data['errors'],data
(evidence/'conductor-scene-tools.json').write_text(json.dumps(data,indent=2)+'\n')
print(data)
