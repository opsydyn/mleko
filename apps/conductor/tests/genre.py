"""Drive the offline Prism player with multiple tags on identical MP3 frames."""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile
from base64 import b64encode
import json
import shutil
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
evidence.mkdir(exist_ok=True)
original = (root / 'Prism.mleko').read_text()
errors, network, results = [], [], {}
demo = (root / 'assets/loop.mp3').read_bytes()

def tagged(tag):
    # Replace the demo encoder tag in memory, leaving every audio frame intact.
    assert demo[:4] == b'ID3\x04' and not any(demo[6:9])
    body = b'\x03' + tag.encode()
    frame = b'TCON' + len(body).to_bytes(4, 'big') + b'\0\0' + body
    assert len(frame) < 128
    return demo[:6] + len(frame).to_bytes(4, 'big') + frame + demo[10+demo[9]:]

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
) as browser:
    p = browser.new_page(offline=True, viewport=dict(width=1360,height=920),
                         reduced_motion='no-preference', accept_downloads=True)
    p.set_default_timeout(60000)
    expect.set_options(timeout=30000)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
    p.on('request', lambda r: network.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    p.set_content((root / 'dist/Prism.html').read_text())
    loaded = '() => window.mleko?.points?.length === 9 && !!mleko.modulation'
    p.wait_for_function(loaded)
    p.evaluate('window.binary=mleko.engine.wasm; window.running=mleko.engine.current; void 0')
    stage = p.frame_locator('#stage').locator
    editor = p.locator('#moduleEditor')
    expect(stage('#title')).to_have_text('Prism')
    expect(p.locator('#tagValue')).to_have_text('No genre tag')

    def check(mode, family):
        p.wait_for_function('''([m,f]) => !mleko.genre.pending && mleko.genre.mode === m
            && mleko.genre.active === f && mleko.modulation?.genre === f
            && mleko.points.length === 9''', arg=[mode, family])
        expect(p.locator('[data-genre="'+mode+'"]')).to_have_attribute('aria-pressed','true')
        m = p.evaluate('mleko.modulation')
        for i,k in enumerate(['trance', 'techno', 'metal', 'other']):
            assert m['milk']['q'+str(10+i)] == int(k==family), m
        return m

    def choose(mode, family=None):
        p.locator('[data-genre="'+mode+'"]').click()
        return check(mode, family or mode)

    def grab(name):
        p.mouse.move(1,1)
        p.screenshot(path=evidence / ('Genre'+name+'.png'))

    def project(source):
        with p.expect_download() as downloaded:
            p.locator('#projectSave').click()
        blob = Path(downloaded.value.path()).read_bytes()
        with ZipFile(BytesIO(blob)) as archive:
            assert archive.testzip() is None
            assert sorted(archive.namelist()) == ['Ice.mleko','Prism.mleko','Spectrum.mleko','Taffeta.mleko']
            for name in archive.namelist():
                assert archive.read(name) == (source.encode() if name == 'Prism.mleko' else (root / name).read_bytes())
        return blob

    results['other'] = check('auto','other')
    grab('Other')
    for family in ['trance','techno','metal']:
        results[family] = choose(family)
        assert p.evaluate('mleko.engine.current === running')
        grab(family.title())
    assert results['metal']['scatter'] > .25 and results['techno']['twist'] == -.6
    assert results['trance']['morph'] > .72
    # The Stage drop handler receives the same recording with a different tag.
    def drop(title, data):
        stage('#title').evaluate("""(el,[name,encoded]) => {
          const dt = new DataTransfer();
          dt.items.add(new File([Uint8Array.from(atob(encoded), c=>c.charCodeAt(0))],
            name+'.mp3', {type:'audio/mpeg'}));
          document.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));
        }""", [title,b64encode(data).decode()])
        expect(stage('#track')).to_have_text(title)
        if stage('#play').get_attribute('aria-pressed') == 'true':
            stage('#play').click()
        p.wait_for_function(loaded)
    for i, (tag, family) in enumerate([('Goa Trance','trance'),('Detroit Techno','techno'),('Black Metal','metal')]):
        drop('Tag test '+str(i+1), tagged(tag))
        check('auto',family)
        expect(p.locator('#tagValue')).to_have_text(tag)
        assert p.evaluate('mleko.genre.format') == 'ID3v2.4'
        if family == 'trance':
            grab('Auto')
            choose('metal')
            choose('auto','trance')
            choose('techno')
    p.locator('#patchOpen').click()
    expect(p.locator('.patchNode.genre .activeGate')).to_contain_text('metal')
    grab('Patch')
    (root/'dist/Prism.zip').write_bytes(project(original))
    p.locator('[data-out="song.genre.trance"]').click()
    p.locator('[data-in="ring.ripple"]').click()
    p.click('#patchCode')
    patched = original.replace('pearls.pulse + song.genre.techno * field.level','song.genre.trance')
    expect(editor).to_have_value(patched)
    typed = patched.replace('ring.ripple <- song.genre.trance','ring.ripple <- song.genre.metal')
    editor.fill(typed)
    p.click('#patchMode')
    expect(p.locator('path[data-from="song.genre.metal"][data-to="ring.ripple"]')).to_have_count(1)
    assert p.evaluate('mleko.engine.current === running')
    p.click('#moduleApply')
    p.wait_for_function('expected=>mleko.source===expected && mleko.modulation?.ripple===1',arg=typed)
    blob = project(typed)
    p.click('#moduleClose')
    p.click('[data-score=Ice]')
    expect(p.locator('#genreBar')).to_be_hidden()
    p.set_input_files('#file',dict(name='Edited.zip',mimeType='application/zip',buffer=blob))
    p.wait_for_function('expected=>mleko.source===expected && mleko.modulation?.ripple===1',arg=typed)
    assert p.evaluate('mleko.engine.wasm === binary')
    p.click('[data-view=weave]')
    w = p.frame_locator('#weave').locator
    expect(w('#name')).to_have_text('Tag test 3')
    w('#file').set_input_files(dict(name='Weave tag.mp3',mimeType='audio/mpeg',buffer=tagged('Acid Techno')))
    expect(w('#name')).to_have_text('Weave tag')
    p.click('[data-view=stage]')
    expect(stage('#track')).to_have_text('Weave tag')
    check('auto','techno')
    choose('other')
    drop('Metal Techno Trance',demo)
    check('auto','other')
    expect(p.locator('#tagValue')).to_have_text('No genre tag')
    choose('metal')
    stage('#motion').click()
    p.wait_for_function('() => mleko.modulation?.scatter===0')
    choose('trance')
    assert p.evaluate('mleko.modulation.morph===0 && mleko.modulation.scatter===0')
    stage('#motion').click()
    p.wait_for_function('() => mleko.modulation?.morph>0')
    widths = [320,375,390,430,768,846,920,1024,1221,1440]
    for width in widths:
        p.set_viewport_size(dict(width=width,height=920))
        assert p.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('nav button, #genreChoices button')].every(b=>
          b.getBoundingClientRect().right<=innerWidth+0.1)"""),width
        if width == 390:
            grab('Phone')
    # Add a Track gate to unmodified Moiré without typing DSL.
    p.click('[data-score=Moire]')
    expect(p.locator('#genreBar')).to_be_hidden()
    p.click('#patchOpen')
    p.click('#patchNew')
    p.select_option('#patchGenre', value='song.genre.trance')
    expect(p.locator('#patchName')).to_have_value('isTrance')
    expect(p.locator('#patchInitial')).to_have_value('song.genre.trance')
    p.get_by_role('button',name='Create signal',exact=True).click()
    expect(p.locator('path[data-from="song.genre.trance"][data-to="isTrance"]')).to_have_count(1)
    p.click('[data-out="isTrance"]')
    p.click('[data-in="ring.ripple"]')
    p.click('#moduleApply')
    p.wait_for_function('() => mleko.modulation?.genre==="trance" && mleko.modulation.ripple===1')
    p.click('#moduleClose')
    expect(p.locator('#genreBar')).to_be_visible()
    p.click('[data-genre=auto]')
    p.wait_for_function('() => mleko.modulation?.genre==="other" && mleko.modulation.ripple===0')
    assert p.evaluate('mleko.engine.wasm === binary')
    assert not errors and not network,(errors,network)
    print(json.dumps(dict(profiles=results,tags=['Goa Trance','Detroit Techno','Black Metal','Acid Techno'],
         fallback=True,override=True,zipRoundTrip=True,moireOptIn=True,patch=True,weave=True,reducedMotion=True,
         widths=widths,errors=errors,network=network),indent=2))
