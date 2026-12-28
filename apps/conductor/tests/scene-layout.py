"""Check sizing, a depth-picked primitive and visual edits on a small screen."""
from pathlib import Path
import json
import shutil
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
errors=[]
widths=[320,355,375,390,435,540,680,720,735,736,768,790,820,860,880,881,960,1024,1050,1090,1200,1360,1600]
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which("chromium"),args=['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']) as b:
    p=b.new_page(offline=True,viewport=dict(width=1360,height=920), reduced_motion='reduce')
    p.on('console', lambda m:errors.append(m.text[:250]) if m.type=='error' else None)
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.set_default_timeout(90000)
    p.set_content((root/'dist/Mleko.html').read_text())
    p.wait_for_function('()=>window.mleko?.points?.length===9')
    p.click('#patchOpen')
    p.click('#sceneMode')
    expect(p.locator('#sceneGlError')).to_be_hidden()
    p.click('#sceneNew')
    p.fill('[aria-label="Entity name"]','Pearl')
    p.select_option('[aria-label="Shape template"]','Seed')
    p.click('.scActions button.scAdd')
    pose=lambda:json.loads(p.locator('#scenePreview').get_attribute('data-pose'))
    assert pose()['from']=='pearl'
    p.click('#scenePreview')
    expect(p.locator('[data-part="0"]')).to_have_attribute('aria-pressed','true')
    p.select_option('[aria-label="Primitive shape"]','gem')
    expect(p.locator('[data-part="0"]')).to_have_text('gem')
    p.click('#sceneAddPart')
    p.click('[aria-label="Add repeat"]')
    assert pose()['parts']==9,pose()
    p.click('#sceneBack')
    assert pose()['parts']==1
    p.click('#sceneForward')
    assert pose()['parts']==9
    p.click('[data-part="0"]')
    for width in widths:
        p.set_viewport_size(dict(width=width,height=844 if width<736 else 768))
        layout=p.evaluate("""()=>{
          const node=s=>document.querySelector(s), rect=s=>node(s).getBoundingClientRect();
          const a=rect('#sceneView'), b=rect('#sceneTransport'), c=rect('#sceneLibrary'), d=rect('#sceneInspector');
          return {
            width:document.documentElement.scrollWidth-innerWidth,
            panel:node('#modules').scrollWidth-node('#modules').clientWidth,
            content:node('#sceneWorkspace').scrollWidth-node('#sceneWorkspace').clientWidth,
            buttons:rect('#sceneAddCue').right-innerWidth,
            overlap:Math.max(a.bottom-b.top,innerWidth<=735?b.bottom-c.top:d.bottom-b.top),
            hidden:rect('#sceneView').width<=0 || d.width<=0 || c.width<=0
          }
        }""")
        assert all(delta<=1 for delta in layout.values()) and not layout['hidden'],(width,layout)
        if width==390:
            p.click('#sceneBack')
            assert pose()['parts']==1
            p.click('[data-part="0"]')
            p.select_option('[aria-label="Finish"]','neon')
            p.evaluate("document.getElementById('sceneWorkspace').scrollTop=0")
            p.screenshot(path=root/'evidence/ScenePhone.png')
            p.click('#patchCode')
            assert 'gem(at: [0,0,0], scale: 0.67+0.2*kick, color: ink, finish: neon)' in p.locator('#moduleEditor').input_value()
            p.click('#sceneMode')
    assert not errors,errors
    print(json.dumps(dict(widths=widths,depthPick=True,repeat=True,phoneEdit=True,errors=errors),indent=2))
