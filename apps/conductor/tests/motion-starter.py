"""Add motion to an existing standalone scene, starting with an uncast entity."""
from pathlib import Path
import json
import shutil
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
errors=[]
with sync_playwright() as pw,pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']) as browser:
    p=browser.new_page(offline=True,viewport=dict(width=1360,height=920))
    p.set_default_timeout(45000)
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text[:250]) if m.type=='error' else None)
    p.set_content((root/'dist/Mleko.html').read_text())
    p.wait_for_function('()=>window.mleko?.points?.length===9')
    el=lambda n:p.locator('#'+n)
    click=lambda n:el(n).click()
    pose=lambda:json.loads(el('scenePreview').get_attribute('data-pose'))
    el('file').set_input_files(str(root/'Spectrum.mleko'))
    p.wait_for_function('()=>mleko.source===mleko.scores.Spectrum')
    click('motionOpen')
    expect(el('sceneMotion')).to_have_attribute('aria-pressed','true')
    click('sceneNew')
    p.fill('[aria-label="Entity name"]','Twin')
    p.select_option('[aria-label="Shape template"]','Helix')
    p.click('.scActions button.scAdd')
    assert pose()['from']=='twin'
    click('sceneMotion')
    p.click('[aria-label="Add show"]')
    expect(el('moTarget')).to_have_value('twin')
    expect(el('moTime')).to_have_value('0')
    assert pose()['from']=='twin',pose()
    p.click('[aria-label="Edit motion beat grid"]')
    for key,value in [('Beats','3'),('Bars','6'),('Origin','0'),('Tempo','120')]:
        ctl=el('moGrid'+key)
        ctl.fill(value)
        ctl.press('Enter')
        expect(ctl).to_have_value(value)
    p.click('[aria-label="Back to keys"]')
    el('sceneSeek').evaluate("e=>{e.value=3;e.dispatchEvent(new Event('input'))}")
    click('sceneAddCue')
    p.click('[aria-label="Add morph"]')
    el('moTarget').select_option('halo')
    el('moUnit').select_option('phrase')
    el('moTime').fill('0.5')
    el('moTime').press('Enter')
    assert pose()['from']=='twin' and pose()['to']=='halo' and abs(pose()['phase']-.5)<.00001
    click('patchCode')
    draft=el('moduleEditor').input_value()
    assert 'grid(beats: 3, bars: 6, origin: 0s, tempo: 120bpm)' in draft
    assert 'entity Twin' in draft and 'at 0beat show(twin)' in draft and 'at 0.5phrase morph(halo' in draft
    click('sceneMode')
    click('moduleApply')
    p.wait_for_function('()=>mleko.engine.current.motion?.length===2')
    assert p.evaluate("mleko.engine.current.motionActors.includes('twin')")
    assert p.evaluate("mleko.engine.motionTimeline().entries[1].time")==4.5
    expect(el('sceneGlError')).to_be_hidden()
    assert not errors,errors
    print(json.dumps(dict(standalone=True,gridWithoutGenre=True,createdActor=True,motionFromScratch=True,
                          applied=True,browserErrors=errors),indent=2))
