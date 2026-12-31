"""Operate the hardware at phone width, then resize and verify the same mounts."""
import hashlib
import json
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
evidence.mkdir(exist_ok=True)
html = (root/'dist/Carbon-Conductor.html').read_bytes()
report = {'errors':[], 'requests':[], 'playerSHA256': hashlib.sha256(html).hexdigest()}
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    report['chromium'] = browser.version
    page = browser.new_page(offline=True, viewport={'width':390, 'height':844},
                            has_touch=True, is_mobile=True, reduced_motion='reduce')
    page.on('pageerror', lambda e: report['errors'].append(str(e.stack or e)))
    page.on('request', lambda r: report['requests'].append(r.url[:80]))
    page.set_default_timeout(18000)
    page.set_content(html.decode())
    page.wait_for_function("""()=>document.body.classList.contains('withHardware') &&
       !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)""")
    client = page.context.new_cdp_session(page)
    knobs = page.locator('.stemRow .hwKnob [role=slider]')
    fader = page.locator('.hwBalance [role=slider]')
    def touch(control, dx, dy):
        control.scroll_into_view_if_needed()
        box = control.bounding_box()
        x, y = box['x']+box['width']/2, box['y']+box['height']/2
        assert control.evaluate('el=>getComputedStyle(el).touchAction') == 'none'
        for k in range(6):
            client.send('Input.dispatchTouchEvent', {
                'type': 'touchMove' if k else 'touchStart',
                'touchPoints': [dict(x=x+dx*k/5, y=y+dy*k/5)]})
        client.send('Input.dispatchTouchEvent', {'type':'touchEnd','touchPoints':[]})
    beat=page.locator('[data-action="beatLock"] button')
    timbre=page.locator('[data-action="timbreLock"] button')
    beat.tap()
    expect(timbre).to_be_disabled()
    beat.tap()
    expect(timbre).to_be_enabled()
    timbre.tap()
    expect(timbre).to_have_attribute('aria-pressed','false')
    formants=page.locator('[data-tone="formants"] [role=slider]')
    touch(formants,0,40)
    expect(formants).to_have_attribute('aria-valuenow','0.65')
    report['touchFormants'] = page.evaluate('mleko.plan.timbre.formants')
    assert report['touchFormants'] == .65 and page.evaluate('!mleko.plan.timbre.enabled')
    touch(formants,0,-40)
    expect(formants).to_have_attribute('aria-valuenow','0.85')
    timbre.tap()
    expect(timbre).to_have_attribute('aria-pressed','true')
    touch(knobs.first,0,60)
    expect(knobs.first).to_have_attribute('aria-valuenow','0.7')
    report['touchGain'] = page.evaluate('mleko.plan.stems[0].gain')
    assert report['touchGain'] == .7 and 'stem(dawn.vocals, gain: 0.7,' in page.evaluate('mleko.source')
    key = page.locator('[data-stem="2"] .hwM button')
    key.tap()
    expect(key).to_have_attribute('aria-pressed','true')
    assert page.evaluate('mleko.plan.stems[2].mute')
    report['faderWidths'] = []
    widths = (390,320,480,940,1160,1512)
    page.evaluate("()=>{window.autoClicks=0;document.getElementById('auto').addEventListener('click',()=>autoClicks++)}")
    for n,width in enumerate(widths*4):
        page.set_viewport_size(dict(width=width, height=844 if width<940 else 982))
        page.wait_for_function("""()=>{
          const mount=document.querySelector('.hwBalance');
          return Math.abs(mount.firstChild.offsetWidth-mount.clientWidth)<=1 &&
              mount.clientWidth>45 && document.documentElement.scrollWidth<=innerWidth;
        }""")
        print('Checking width', width, flush=True)
        length=fader.bounding_box()['width']
        if n<len(widths): report['faderWidths'].append([width,length])
        touch(fader,(length-30)*.25,0)
        page.wait_for_function('()=>Math.abs(mleko.snapshot().mix-.75)<.01')
        # Tap immediately after dragging, even when the viewport just changed.
        assert page.locator('#auto').get_attribute('aria-pressed')=='false'
        page.locator('[data-action="auto"] button').tap()
        expect(page.locator('#auto')).to_have_attribute('aria-pressed','true')
        expect(fader).to_have_attribute('aria-valuenow','0.5')
        assert page.evaluate('autoClicks')==n+1
        if n==0:
            page.wait_for_timeout(400)
            page.screenshot(path=str(evidence/'ConductorHardwarePhone.png'),full_page=True)
    report['autoTaps'] = page.evaluate('autoClicks')
    assert report['autoTaps']==24
    assert page.evaluate('document.querySelectorAll(".hw:not(.panelPart,.selectKey)").length')==44
    assert page.evaluate('document.querySelectorAll(".hw.selectKey:not(.panelPart)").length')==11
    assert page.evaluate('mleko.plan.stems[0].gain===.7 && mleko.plan.stems[2].mute')
    key.tap()
    for i,steps in enumerate((0,2,1,3,4,1,2,1)):
        for _ in range(steps):
            knobs.nth(i).press('PageDown')
    page.locator('[data-stem="4"] .hwM button').tap()
    page.locator('#level .hwKnob [role=slider]').press('PageDown')
    # Capture the live automated mix using the same UI as a performer.
    page.locator('#motion').click()
    page.locator('[data-action="together"] button').click()
    page.mouse.move(2,2)
    page.wait_for_function("""()=>mleko.snapshot().stems.conductor?.section==='drop' &&
        mleko.snapshot().stems.scene.progress===1 && document.getElementById('conductState').textContent==='Drop'""")
    page.screenshot(path=str(evidence/'ConductorHardware.png'),full_page=True)
    report['activeGains'] = page.evaluate('mleko.plan.stems.map(s=>s.gain)')
    assert page.evaluate('mleko.transport.rowAt().reason==="locked"')
    page.locator('[data-action="together"] button').click()
    report['stats'] = page.evaluate('mleko.transport.stats')
    assert not report['errors'] and not report['requests'] and not report['stats']['misses'],report
(evidence/'conductor-touch.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
print(json.dumps(report))
