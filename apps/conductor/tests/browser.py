"""Open the exact packaged HTML offline, exercise both surfaces and save frames."""
from pathlib import Path
import json
import shutil
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
evidence.mkdir(exist_ok=True)
errors, requests, states = [], [], []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
) as browser:
    page = browser.new_page(offline=True, viewport=dict(width=1360, height=920), reduced_motion='reduce')
    page.set_default_timeout(25000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
    page.on('request', lambda r: requests.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    # file:// navigation is disabled on some managed hosts.
    page.set_content((root / 'dist/Mleko.html').read_text())
    page.wait_for_function("() => window.mleko?.active === 'stage'")
    page.evaluate("window.original = mleko.engine.wasm; void 0")
    stage = page.frame_locator('#stage')
    weave = page.frame_locator('#weave')
    def score(key):
        page.locator('[data-score='+key+']').click()
    def state(view, kind, title, capture=None):
        data = page.evaluate("""() => {
            const {engine,active}=mleko;
            return [active,engine.current.kind,engine.current.title,engine.wasm===original];
        }""")
        assert data == [view,kind,title,True], data
        f = stage if view == 'stage' else weave
        expect(f.locator('#title')).to_have_text(title)
        expect(f.locator('.point' if view == 'stage' else '.pin')).to_have_count(9)
        assert page.locator('#'+view).is_visible()
        assert not page.locator('#'+('stage' if view=='weave' else 'weave')).is_visible()
        states.append(data[:3])
        if capture:
            page.wait_for_timeout(450)
            page.screenshot(path=evidence / (capture + '.png'))
    score('Ice')
    state('stage','stage','Ice','Ice')
    stage.locator('#play').click()
    expect(stage.locator('#play')).to_have_attribute('aria-pressed','true')
    page.keyboard.press('2')
    score('Lacquer')
    state('stage','stage','Lacquer')
    expect(stage.locator('#play')).to_have_attribute('aria-pressed','true')
    stage.locator('#play').click()
    stage.locator('#seek').press('Home')
    state('stage','stage','Lacquer','Lacquer')
    # A rejected apply cannot change the active program. A valid edit
    # should stay with its example across a round trip through another view.
    stage.locator('#score').click()
    editor = stage.locator('#source')
    src = editor.input_value()
    page.evaluate('window.lacquer=mleko.engine.current;void 0')
    editor.fill(src.replace('ring.press','song.press'))
    stage.locator('#apply').click()
    expect(stage.locator('#status')).to_contain_text('Expected Surface, found Track')
    assert page.evaluate('mleko.engine.current===lacquer')
    editor.fill(src.replace('lines: 108','lines: 105'))
    stage.locator('#apply').click()
    assert page.evaluate('mleko.engine.current.rows') == 105
    score('Midway')
    expect(stage.locator('#milkGraph')).to_have_attribute('aria-pressed','true')
    expect(stage.locator('#milkGPU')).to_be_visible()
    expect(stage.locator('#theatre')).to_be_visible()
    page.wait_for_timeout(1100)
    state('stage','stage','Phantom Midway Live','Midway')
    stage.locator('#burst').click()
    stage.locator('#play').click()
    expect(stage.locator('#play')).to_have_attribute('aria-pressed','true')
    score('Taffeta')
    expect(stage.locator('#play')).to_have_attribute('aria-pressed','false')
    page.wait_for_timeout(4800)
    state('weave','weave','Taffeta','Taffeta')
    weave.locator('.pin').nth(4).click()
    expect(weave.locator('#play')).to_have_attribute('aria-label','Pause')
    score('Lacquer')
    expect(weave.locator('#play')).to_have_attribute('aria-label','Play')
    assert page.evaluate('mleko.engine.current.rows') == 105
    score('Duet')
    state('stage','hybrid','Duet','Duet-Stage')
    page.evaluate('window.duet=mleko.engine.current; void 0')
    page.locator('[data-view=weave]').click()
    page.wait_for_timeout(4800)
    state('weave','hybrid','Duet','Duet-Weave')
    page.locator('[data-view=stage]').click()
    assert page.evaluate('mleko.engine.current===duet')
    # Valid, re-titled scores choose their surface by type. Invalid files
    # report source locations and leave the accepted score in place.
    def open_score(code):
        page.locator('#file').set_input_files(dict(name='External.mleko',
            mimeType='text/plain',buffer=code.encode()))
    wrong_name = (root/'Taffeta.mleko').read_text().replace('"Taffeta"','"Ice"')
    open_score(wrong_name)
    page.wait_for_function("() => mleko.active==='weave'")
    state('weave','weave','Ice')
    open_score(wrong_name.replace('bind silk.width','bind song.width'))
    expect(page.locator('#notice')).to_contain_text('Expected Fabric, found Track')
    assert page.evaluate('mleko.source')==wrong_name
    # Check the stage editor can apply a Weave program without a reload.
    score('Ice')
    stage.locator('#score').click()
    editor.fill((root / 'Taffeta.mleko').read_text())
    stage.locator('#apply').click()
    state('weave','weave','Taffeta')
    for w in [390,320,768,1024]:
        page.set_viewport_size(dict(width=w, height=844))
        for key in ['Duet','Ice']:
            score(key)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (w,key)
    assert not errors, errors
    assert not requests, requests
    print(json.dumps(dict(browser=browser.version,offline=True,states=states,
          moduleIdentity=True,stage3D='WebGL 2 via SwiftShader',screenWidths=[1360,390,320,768,1024],
          consoleErrors=errors,networkRequests=requests),indent=2))
