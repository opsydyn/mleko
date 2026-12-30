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
original = (root / 'Continuum.mleko').read_text()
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
    desktop = dict(width=1440, height=960)
    page = browser.new_page(offline=True, viewport=desktop, reduced_motion='no-preference',
                            accept_downloads=True)
    page.set_default_timeout(60000)
    expect.set_options(timeout=18000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:300]) if m.type == 'error' else None)
    page.on('request', lambda r: requests.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    page.set_content((root / 'dist/Continuum.html').read_text())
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
        page.screenshot(path=proof / ('Continuum' + name + '.png'))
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
            (proof / ('Continuum' + name + '.png')).write_bytes(blob)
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
            assert sorted(archive.namelist()) == sorted(['Continuum.mleko', *imports])
            assert archive.read('Continuum.mleko').decode() == text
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
    # The parallel abstraction key provides a second exact seek to the same
    # instant, even with the incoming iris deliberately postponed in Code.
    shared = next(e['index'] for e in entries if e['lane'] == 'abstract' and e['time'] == start['time'])
    middle = ev('mleko.engine.motionTimeline().secondsAt(20)')
    end = ev('mleko.engine.motionTimeline().secondsAt(24)')
    result.update(interruptSeconds=start['time'], middleSeconds=middle, landingSeconds=end)
    expect(el('sceneMotion')).to_have_attribute('aria-pressed', 'true')
    expect(el('moKey')).to_have_value('2')
    result['morph'] = pose()
    for name, value in dict(halo=0.176, bloom=0.324, iris=0.5).items():
        assert abs(result['morph']['weights'][name] - value) < 1e-8, result
    expect(el('sceneCaption')).to_have_text('halo + bloom → iris')
    result['meters'] = ev("""Object.fromEntries(
        [...document.querySelectorAll('#sceneCast .scActor')].map(b =>
          [b.dataset.actor,b.querySelector('.scWeight').textContent]))""")
    assert result['meters'] == dict(halo='17.6%', bloom='32.4%', iris='50%', shards='')
    # Durations 1 and 2 have the same end. Both must still be editable.
    for index in [1, 2, 6, 7, 8]:
        handle = find('[data-motion="' + str(index) + '"] .moEnd')
        assert handle.evaluate("""el=>{
          const r=el.getBoundingClientRect();
          return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el;
        }"""), index
    result['handlesReachable'] = True
    morph = pixels()
    snap('Morph')
    archive = export(original)
    (root / 'dist/Continuum.zip').write_bytes(archive)

    result['handoff'] = onset(2)
    for name, value in dict(halo=0.352, bloom=0.648).items():
        assert abs(result['handoff']['weights'][name] - value) < 1e-8, result
    interrupted = pixels('Interrupted')
    snap('Handoff')
    result['canvas'] = dict(width=interrupted.width, height=interrupted.height)
    seek(start['time'] - .001)
    before = pixels()
    seek(start['time'] + .001)
    after = pixels()
    # The range scrubber snaps to milliseconds. Seek one millisecond beyond
    # the landing to prevent rounding onto the last frame of the transition.
    result['iris'] = seek(end + .001)
    assert result['iris']['weights']['iris'] == 1, result['iris']
    landing = pixels()
    snap('Iris')
    onset(2)
    repeat = diff(interrupted, pixels())
    assert repeat['maximum'] == 0, repeat
    click('patchCode')
    assert editor.input_value() == original
    snap('Source')

    delayed = original.replace('at 1phrase morph(iris', 'at 17beat morph(iris')
    assert delayed != original
    edit(delayed)
    expect(el('moUnit')).to_have_value('beat')
    expect(el('moTime')).to_have_value('17')
    result['reference'] = onset(shared)
    reference = pixels('Uninterrupted')
    comparison = diff(reference, interrupted)
    assert comparison['maximum'] == 0, comparison
    result['pixels'] = dict(onsetVsDelayed=comparison, onsetAfterSeek=repeat,
                            beforeVsOnset=diff(before, interrupted),
                            onsetVsAfter=diff(interrupted, after),
                            onsetVsMid=diff(interrupted, morph), midVsLanding=diff(morph, landing))
    assert result['pixels']['onsetVsMid']['meanAbsoluteRGB'] > 1, result
    assert result['pixels']['midVsLanding']['meanAbsoluteRGB'] > 1, result
    print(result['pixels'], file=sys.stderr, flush=True)

    # Late interruption with the near-solid lotus still in view. This
    # exercises the physical pass as well as the tracers and particle pass.
    late = original.replace('over: 5bar', 'over: 13beat')
    edit(late)
    assert onset(2)['weights']['bloom'] > .98
    solid = pixels()
    edit(late.replace('at 1phrase morph(iris', 'at 17beat morph(iris'))
    onset(shared)
    result['solidHandoff'] = diff(solid, pixels())
    assert result['solidHandoff']['maximum'] == 0, result['solidHandoff']

    # Replace each participant independently at the same clock instant.
    # This catches a renderer that reports three weights but drops one mesh.
    result['replacements'] = {}
    for actor, key in [('halo', 'show('), ('bloom', 'morph('), ('iris', 'morph(')]:
        replacement = original.replace(key + actor, key + 'shards', 1)
        edit(replacement)
        assert abs(pose()['weights']['shards'] - result['morph']['weights'][actor]) < 1e-8
        delta = diff(morph, pixels())
        assert delta['meanAbsoluteRGB'] > .1, (actor, delta)
        result['replacements'][actor] = delta

    # Two section-relative redirects happen before halfway. Replacing the
    # incoming key with an independent, zero-progress abstraction gives us
    # another exact-time reference for each onset, including the fourth actor.
    edit(original)
    chain = []
    for key in [7, 8]:
        instant = onset(key)
        assert sum(w > 0 for w in instant['weights'].values()) == key - 5, instant
        chain.append(pixels())
    el('moKey').select_option('8')
    result['four'] = pose()
    assert sum(w > 0 for w in result['four']['weights'].values()) == 4, result['four']
    snap('Four')
    # Removing a shape can shrink the timeline. Hold the original canvas
    # size for the comparison so the projection and sampling grid are fixed.
    el('scenePreview').evaluate("c=>c.style.height=c.clientHeight+'px'")
    result['chainPixels'] = {}
    for key, offset in [(7, 19), (8, 22)]:
        anchor = 'after drop(last) by ' + str(offset) + 'beat '
        line = next(s.strip() for s in original.splitlines() if s.strip().startswith(anchor))
        edit(original.replace(line, anchor + 'abstract(to: 0.02, over: 1beat)'))
        onset(key)
        delta = diff(chain[key - 7], pixels())
        assert delta['maximum'] == 0, (key, delta)
        result['chainPixels'][offset] = delta

    # Fill the whole atlas, including two bindings of Orrery and built-ins.
    extra = """  let dancer : Entity = robot(ink: gold, move: lock)
  let wings : Entity = butterfly(ink: ice, flutter: 1)
  let sibling : Entity = Orrery(ink: orange)
  let stone : Entity = prism(ink: cream, spin: 0.28)
"""
    added = ''.join('    at ' + str(17+i) + 'beat morph(' + actor +
                    ', over: 2beat, twist: 0.36)\n'
                    for i, actor in enumerate(['shards','dancer','wings','sibling','stone']))
    all_eight = original.replace('  motion(ring)', extra + '  motion(ring)').replace(
        '    before drop(1) by 4beat morph', added + '    before drop(1) by 4beat morph')
    edit(all_eight)
    el('moKey').select_option('7')
    result['eight'] = pose()['weights']
    assert len(result['eight']) == 8 and min(result['eight'].values()) > 0, result['eight']
    assert diff(pixels(), morph)['meanAbsoluteRGB'] > .1
    el('scenePreview').evaluate("c=>c.style.removeProperty('height')")
    # Resize the incoming key visually and verify the exact DSL and saved
    # archive. Restore the original bundle from the editor's own download.
    edit(original)
    expect(el('moUnit')).to_have_value('phrase')
    assert diff(morph, pixels())['maximum'] == 0
    el('moOver').fill('1.5')
    el('moOver').press('Enter')
    expect(el('moOver')).to_have_value('1.5')
    assert ev('mleko.engine.current===startPlan')
    click('patchCode')
    changed = original.replace('at 1phrase morph(iris, over: 2bar', 'at 1phrase morph(iris, over: 1.5bar')
    assert changed != original and editor.input_value() == changed
    click('sceneMode')
    export(changed)
    click('moduleApply')
    wait('text=>mleko.source===text', arg=changed)
    wait(live)
    assert ev('mleko.engine.current.motion[2].over') == 1.5
    click('moduleClose')
    el('file').set_input_files(dict(name='Continuum.zip', mimeType='application/zip', buffer=archive))
    wait('text=>mleko.source===text && !!mleko.modulation', arg=original)
    result.update(codeToVisual=True, visualToCode=True, apply=True, archiveRoundtrip=True)

    stage = page.frame_locator('#stage').locator
    ev("t=>document.getElementById('stage').contentWindow.instrument.seekSeconds(t)", middle)
    expect(stage('#formation')).to_contain_text('Orrery')
    expect(stage('#percent')).to_have_text(str(round(100 * result['morph']['abstract'])) + '%')
    result['stage'] = stage('#formation').text_content()
    assert 'Turbine + Lotus → Orrery' in result['stage'], result['stage']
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
    (proof / 'continuum.json').write_text(report + '\n')
    print(report)
