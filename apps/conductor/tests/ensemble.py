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
original = (root / 'Ensemble.mleko').read_text()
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
    page.set_content((root / 'dist/Ensemble.html').read_text())
    ev, wait, find = page.evaluate, page.wait_for_function, page.locator
    live = '() => window.mleko?.points?.length === 9 && !!mleko.modulation'
    wait(live, timeout=110000)
    expect(find(".voiceBar")).to_be_visible(timeout=50000)

    def el(name):
        return find('#' + name)

    def click(name):
        el(name).click()

    def snap(name):
        page.mouse.move(2, 2)
        page.wait_for_timeout(350)
        page.screenshot(path=proof / ('Ensemble' + name + '.png'))
        print(name, file=sys.stderr, flush=True)

    def pose():
        expect(el('sceneGlError')).to_be_hidden()
        expect(el('sceneBlocked')).to_be_hidden()
        data = json.loads(el('scenePreview').get_attribute('data-pose'))
        for voice in data['voices']:
            if voice.get('weights'):
                assert min(voice['weights']) >= 0 and abs(sum(voice['weights'])-1)<1e-10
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
            (proof / ('Ensemble' + name + '.png')).write_bytes(blob)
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
            assert sorted(archive.namelist()) == sorted(['Ensemble.mleko', *imports])
            assert archive.read('Ensemble.mleko').decode() == text
            for path in imports:
                assert archive.read(path) == (root / path).read_bytes()
        return blob

    editor = el('moduleEditor')

    voice=lambda name: find('[data-voice="' + name + '"]')
    def number(id, value):
        el(id).fill(str(value))
        el(id).press('Enter')
        expect(el(id)).to_have_value(str(value))

    def source(text, marker):
        if not editor.is_visible(): click('patchCode')
        editor.fill(text)
        editor.evaluate('(e,s)=>{let i=e.value.indexOf(s);e.setSelectionRange(i,i)}', marker)
        click('sceneMode')
        expect(el('sceneBlocked')).to_be_hidden()
    ev('window.startPlan=mleko.engine.current; void 0')
    timeline=ev('JSON.parse(JSON.stringify(mleko.engine.motionTimeline()))')
    center=ev('mleko.engine.motionTimeline().secondsAt(20)')
    result['middle']=pose()
    assert [a['voice'] for a in result['middle']['voices']]==['lead','luna','sol']
    assert len({tuple(a['weights']) for a in result['middle']['voices']})==3
    expect(el('moKey')).to_have_value('2')
    expect(el('moDynamics')).to_have_attribute('aria-checked','true')
    base=pixels()
    snap('Studio')
    archive=export(original)
    (root/'dist/Ensemble.zip').write_bytes(archive)
    voice('luna').click()
    expect(el('moInertia')).to_have_value('0.35')
    assert pose()['voices']==result['middle']['voices']
    assert not diff(base,pixels())['maximum']
    click('voicePlace')
    expect(el('voice-coupling')).to_have_value('0.48')
    snap('Position')
    number('voice-coupling',-0.8)
    expect(el('voice-coupling')).to_have_value('-0.8')
    assert pose()['voices'][1]['placement']['x']<-.74
    result['placementChange']=diff(base,pixels())
    assert result['placementChange']['meanAbsoluteRGB']>0.1
    click('sceneBack')
    expect(el('voice-coupling')).to_have_value('0.48')
    click('voicePlace')
    number('moSpring',0.15)
    click('moDynamicsSource')
    edited=original.replace('spring: 0.95','spring: 0.15')
    assert editor.input_value()==edited
    assert 'spring: 0.15' in editor.evaluate('e=>e.value.slice(e.selectionStart,e.selectionEnd)')
    snap('Source')
    revised=edited.replace('spring: 0.26','spring: 0.96')
    source(revised,'at 3bar morph(iris')
    expect(voice('sol')).to_have_attribute('aria-pressed','true')
    expect(el('moSpring')).to_have_value('0.96')
    expect(el('moKey')).to_have_value('2')
    click('moDynamics')
    expect(el('moDynamics')).to_have_attribute('aria-checked','false')
    click('sceneBack')
    expect(el('moSpring')).to_have_value('0.96')
    click('voiceAdd')
    pose4=pose()
    assert len(pose4['voices'])==4
    result['newVoice']=pose4['voices'][3]
    number('voice-size',0.25)
    find('[aria-label="Remove voice"]').click()
    assert len(pose()['voices'])==3
    click('sceneBack')
    assert len(pose()['voices'])==4
    source(revised,'at 1phrase morph(iris')
    expect(voice('lead')).to_have_attribute('aria-pressed','true')
    assert ev('mleko.engine.current===startPlan')
    onset(2)
    result['turn']=pose()
    result['after']=seek(timeline['entries'][2]['time']+0.5)
    result['landing']=seek(timeline['entries'][2]['end']+.005)
    assert result['landing']['weights']['iris']==1
    el('moKey').select_option('4')
    assert all(v['kind']=='explode' for v in pose()['voices'])
    snap('Swarm')
    export(revised)
    click('moduleApply')
    wait('text=>mleko.source===text',arg=revised)
    wait(live)
    assert ev('mleko.engine.current.voices[1].dynamics.spring===0.96')
    click('moduleClose')
    el('file').set_input_files(dict(name='Ensemble.zip',mimeType='application/zip',buffer=archive))
    wait('text=>mleko.source===text && !!mleko.modulation',arg=original)
    assert ev('mleko.engine.current.voices[1].dynamics.spring===0.26')
    result.update(codeToVisual=True,visualToCode=True,apply=True,archiveRoundtrip=True)
    stage=page.frame_locator('#stage').locator
    ev("t=>document.getElementById('stage').contentWindow.instrument.seekSeconds(t)",center)
    expect(stage('#formation')).to_contain_text('Orrery')
    result['stage']=stage('#formation').text_content()
    snap('Stage')
    click('motionOpen')
    wait("document.getElementById('moKey').offsetWidth>0")
    el('moKey').select_option('2')
    result['widths']=[320,390,735,768,940,1024,1200,1440]
    for width in result['widths']:
        page.set_viewport_size(dict(width=width,height=844))
        borders=ev("""()=>['modules','sceneWorkspace','sceneTransport','sceneInspector','genreBar'].map(id=>{
            const el=document.getElementById(id);
            return el.scrollWidth-el.clientWidth;
        })""")
        assert max(borders)<=1, (width,borders)
        if width==390:
            el('sceneWorkspace').evaluate("e=>e.scrollTop=0")
            snap('Phone')
    assert not errors,errors
    assert not requests,requests
    result.update(browser=browser.version,backend='WebGL2 via SwiftShader',browserErrors=errors,network=requests)
    report=json.dumps(result,indent=2)
    (proof/'ensemble.json').write_text(report+'\n')
    print(report)
