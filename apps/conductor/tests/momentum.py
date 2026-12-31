"""Offline WebGL integration, including pixel comparisons across a redirected morph."""

from base64 import b64decode
from io import BytesIO
import json
from pathlib import Path
import shutil
import sys
from zipfile import ZipFile

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[1]
proof = root / 'evidence'
proof.mkdir(exist_ok=True)
original = (root / 'Momentum.mleko').read_text()
result, errors, requests = {}, [], []


def diff(a, b):
    """Compare rendered pixels, independent of captions, selection or pointer position."""
    assert a.size == b.size
    delta = ImageChops.difference(a, b)
    return dict(meanAbsoluteRGB=sum(ImageStat.Stat(delta).mean) / 3,
                maximum=max(hi for lo, hi in delta.getextrema()))


with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
) as browser:
    desktop = dict(width=1480, height=1040)
    page = browser.new_page(offline=True, viewport=desktop, reduced_motion='no-preference',
                            accept_downloads=True)
    page.set_default_timeout(60000)
    expect.set_options(timeout=18000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:300]) if m.type == 'error' else None)
    page.on('request', lambda r: requests.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    page.set_content((root / 'dist/Momentum.html').read_text())
    ev, wait, find = page.evaluate, page.wait_for_function, page.locator
    live = '() => window.mleko?.points?.length === 9 && !!mleko.modulation'
    wait(live)

    def el(name):
        return find('#' + name)

    def click(name):
        el(name).click()

    def snap(name):
        page.mouse.move(2, 2)
        page.wait_for_timeout(350)
        page.screenshot(path=proof / ('Momentum' + name + '.png'))
        print(name, file=sys.stderr, flush=True)

    def pose():
        expect(el('sceneGlError')).to_be_hidden()
        expect(el('sceneBlocked')).to_be_hidden()
        data = json.loads(el('scenePreview').get_attribute('data-pose'))
        weights = data['weights']
        assert min(weights.values()) >= 0 and abs(sum(weights.values()) - 1) < 1e-10, data
        return data

    def pixels(name=None):
        data = el('scenePreview').evaluate("""canvas=>{
            const gl=canvas.getContext('webgl2');
            if(gl.isContextLost() || gl.getError()) throw Error('WebGL draw failed');
            return canvas.toDataURL('image/png').split(',')[1];
        }""")
        blob = b64decode(data)
        if name:
            (proof / ('Momentum' + name + '.png')).write_bytes(blob)
        return Image.open(BytesIO(blob)).convert('RGB')

    def onset(key):
        el('moKey').select_option(str(key))
        find('[aria-label="Seek to key onset"]').click()
        return pose()

    def seek(seconds):
        el('sceneSeek').evaluate("""(e,t)=>{
            e.value=t;
            e.dispatchEvent(new Event('input'));
        }""", seconds)
        return pose()

    def export(text):
        with page.expect_download() as downloaded:
            click('projectSave')
        blob = downloaded.value.path().read_bytes()
        with ZipFile(BytesIO(blob)) as archive:
            imports = ['Ice.mleko', 'Spectrum.mleko', 'Taffeta.mleko']
            assert sorted(archive.namelist()) == sorted(['Momentum.mleko', *imports])
            assert archive.read('Momentum.mleko').decode() == text
            for path in imports:
                assert archive.read(path) == (root / path).read_bytes()
        return blob

    editor = el('moduleEditor')

    def edit(text):
        if not editor.is_visible():
            click('patchCode')
        editor.fill(text)
        editor.evaluate("""e=>{
            const start=e.value.indexOf('at 1phrase morph') !== -1
                ? e.value.indexOf('at 1phrase morph') : e.value.indexOf('at 17beat morph');
            e.setSelectionRange(start, start);
        }""")
        click('sceneMode')
        expect(el('sceneBlocked')).to_be_hidden()
        expect(el('moKey')).to_have_value('2')

    ev('window.startPlan=mleko.engine.current; void 0')
    timeline = ev('JSON.parse(JSON.stringify(mleko.engine.motionTimeline()))')
    entries = timeline['entries']
    start = entries[2]
    assert start['beat'] == 16 and start['duration'] == 8

    midpoint = ev('mleko.engine.motionTimeline().secondsAt(20)')
    expect(el('moKey')).to_have_value('2')
    expect(el('moMomentum')).to_have_value('carry')
    expect(find('[data-actor-curve]')).to_have_count(4)
    result['middle']=pose()
    assert abs(result['middle']['weights']['iris']-.5) < 1e-10
    assert result['middle']['weights']['bloom'] > .43
    assert result['middle']['velocity']['iris'] > .60
    assert 'carry' in el('sceneStats').text_content()
    middleImage=pixels()
    snap('Morph')
    archive=export(original)
    (root/'dist/Momentum.zip').write_bytes(archive)
    find('[aria-label="Seek two beats before this morph"]').click()
    assert abs(ev("mleko.engine.motionTimeline().beatAt(+document.querySelector('#sceneSeek').value)")-14)<.002
    # Compare the first redirect with resetting at exactly the same instant.
    handoff=onset(2)
    result['handoff']=handoff
    assert abs(handoff['weights']['bloom']-.648)<1e-10
    assert abs(handoff['velocity']['bloom']-.16068)<1e-7
    assert handoff['velocity']['iris']==0
    assert ev("document.querySelector('[data-actor=bloom] .scWeight').dataset.direction")=='up'
    image=pixels()
    snap('Handoff')
    result['turn']=seek(start['time']+.5)
    assert result['turn']['weights']['bloom'] > .70
    snap('Turn')
    result['landing']=seek(start['end']+.001)
    assert result['landing']['weights']['iris']==1
    assert all(v==0 for v in result['landing']['velocity'].values())
    snap('Iris')
    onset(2)
    assert diff(image,pixels())['maximum']==0
    el('moKey').select_option('8')
    result['chain']=pose()
    assert sum(w>0 for w in result['chain']['weights'].values())==4
    snap('Four')
    el('moKey').select_option('2')
    find('[aria-label="Show motion source"]').click()
    assert editor.input_value()==original
    assert 'momentum: carry' in editor.evaluate('e=>e.value.slice(e.selectionStart,e.selectionEnd)')
    snap('Source')
    click('sceneMode')
    el('moMomentum').select_option('reset')
    expect(el('moMomentum')).to_have_value('reset')
    el('moKey').select_option('2')
    result['resetMiddle']=pose()
    result['difference']=diff(middleImage,pixels())
    assert result['difference']['meanAbsoluteRGB']>1
    result['reset']=onset(2)
    assert not any(result['reset']['velocity'].values())
    result['onsetDifference']=diff(image,pixels())
    assert result['onsetDifference']['maximum']==0
    seek(start['time']+.5)
    snap('Reset')
    revised=original.replace('momentum: carry','momentum: reset',1)
    click('patchCode')
    assert editor.input_value()==revised
    edit(original)
    expect(el('moMomentum')).to_have_value('carry')
    el('moMomentum').select_option('')
    expect(el('moMomentum')).to_have_value('')
    click('patchCode')
    assert editor.input_value()==original.replace(', momentum: carry','',1)
    edit(revised)
    expect(el('moMomentum')).to_have_value('reset')
    assert ev('mleko.engine.current===startPlan')
    export(revised)
    click('moduleApply')
    wait('text=>mleko.source===text',arg=revised)
    wait(live)
    assert ev("mleko.engine.current.motion[2].momentum==='reset'")
    click('moduleClose')
    el('file').set_input_files(dict(name='Momentum.zip',mimeType='application/zip',buffer=archive))
    wait('text=>mleko.source===text && !!mleko.modulation',arg=original)
    assert ev("mleko.engine.current.motion[2].momentum==='carry'")
    result.update(codeToVisual=True,visualToCode=True,apply=True,archiveRoundtrip=True)
    stage=page.frame_locator('#stage').locator
    ev("t=>document.getElementById('stage').contentWindow.instrument.seekSeconds(t)",midpoint)
    expect(stage('#formation')).to_contain_text('Orrery')
    result['stage']=stage('#formation').text_content()
    assert 'Turbine + Lotus → Orrery' in result['stage']
    snap('Stage')

    click('motionOpen')
    wait("document.getElementById('moKey').offsetWidth>0")
    el('moKey').select_option('2')
    result['widths'] = [320, 390, 735, 768, 940, 1024, 1200, 1440]
    for width in result['widths']:
        page.set_viewport_size(dict(width=width, height=844))
        borders = ev("""()=>['modules','sceneWorkspace','sceneTransport','sceneInspector','genreBar'].map(id=>{
            const el=document.getElementById(id);
            return el.scrollWidth-el.clientWidth;
        })""")
        assert max(borders) <= 1, (width, borders)
        assert ev("[...document.querySelectorAll('nav button')].every(b=>b.getBoundingClientRect().right<=innerWidth+.1)"), width
        if width == 390:
            el('sceneWorkspace').evaluate("e=>e.scrollTop=0")
            assert abs(pose()['weights']['iris'] - .5) < 1e-8
            snap('Phone')
    assert not errors, errors
    assert not requests, requests
    result.update(browser=browser.version, backend='WebGL2 via SwiftShader', browserErrors=errors, network=requests)
    report = json.dumps(result, indent=2)
    (proof / 'momentum.json').write_text(report + '\n')
    print(report)
