"""Check the real offline import picker, inspector and both score editors."""
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
evidence.mkdir(exist_ok=True)
builtins = {name: (root / name).read_text() for name in
            ['Ice.mleko', 'Taffeta.mleko', 'Midway.mleko', 'Moire.mleko']}
entry, ice = builtins['Moire.mleko'], builtins['Ice.mleko']
errors, requests, rejected = [], [], []
widths = [320, 390, 446, 768, 791, 901, 1101, 1360]


def upload(name, source):
    content = source.encode() if isinstance(source, str) else source
    return dict(name=name, mimeType='text/plain', buffer=content)


with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
) as browser:
    p = browser.new_page(offline=True, viewport=dict(width=1360, height=920),
                         reduced_motion='reduce', accept_downloads=True)
    p.set_default_timeout(30000)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
    p.on('request', lambda r: requests.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    p.set_content((root / 'dist/Mleko.html').read_text())
    p.wait_for_function('() => window.mleko?.points?.length === 9')
    p.evaluate('window.original = mleko.engine.wasm; void 0')
    stage = p.frame_locator('#stage').locator
    weave = p.frame_locator('#weave').locator

    def inspect(name, text):
        p.locator('[data-module="' + name + '"]').click()
        expect(p.locator('#moduleName')).to_have_text(name)
        assert p.text_content('#moduleCode') == text, name

    def reject(files, message):
        p.set_input_files('#file', files)
        expect(p.locator('#notice')).to_contain_text(message)
        assert p.evaluate('mleko.engine.current === accepted && mleko.source === acceptedCode')
        rejected.append(p.text_content('#notice'))

    expect(p.locator('#imports')).to_have_text('3 imports')
    p.click('#imports')
    expect(p.locator('#modules')).to_be_visible()
    for name, text in builtins.items():
        inspect(name, text)
    p.screenshot(path=evidence / 'Imports.png')
    p.keyboard.press('Escape')
    expect(p.locator('#modules')).to_be_hidden()

    # A dependency edited in its own tab should be used by the next Moiré run.
    p.click('[data-score=Ice]')
    expect(p.locator('#imports')).to_be_hidden()
    stage('#score').click()
    edited = ice.replace('repeats: 5', 'repeats: 4')
    stage('#source').fill(edited)
    stage('#apply').click()
    p.click('[data-score=Moire]')
    assert p.evaluate('mleko.engine.current.repeats') == 4
    p.click('#imports')
    inspect('Ice.mleko', edited)
    p.click('#moduleClose')

    # Out-of-order batch, renamed stage, local override of an example, and
    # fallback to a bundled scene. Preserve BOM, CRLF and markup as source text.
    dep = 'Café Glacé.mleko'
    custom = '\ufeff# <b>Not HTML</b>\r\n' + ice
    silk = builtins['Taffeta.mleko'].replace('threads: 92', 'threads: 88')
    main = entry.replace('./Ice.mleko', './' + dep).replace('"Moiré"', '"Double Exposure"')
    batch = [upload(dep, custom), upload('Double.mleko', main), upload('Taffeta.mleko', silk)]
    p.set_input_files('#file', batch)
    expect(stage('#title')).to_have_text('Double Exposure')
    assert p.evaluate('[mleko.filename, mleko.engine.current.weave.threads]') == ['Double.mleko', 88]
    p.click('#imports')
    inspect('Taffeta.mleko', silk)
    inspect(dep, custom)
    expect(p.locator('#moduleCode b')).to_have_count(0)
    with p.expect_download() as save:
        p.click('#moduleSave')
    assert save.value.suggested_filename == dep
    assert Path(save.value.path()).read_bytes() == custom.encode()
    p.click('#moduleClose')

    # Edits and native Weave placement must keep the original dependency map.
    stage('#score').click()
    updated = main.replace('lines: 64', 'lines: 68')
    stage('#source').fill(updated)
    stage('#apply').click()
    assert p.evaluate('mleko.engine.current.rows') == 68
    p.click('[data-view=weave]')
    weave('#edit').click()
    expect(weave('#diagnostic')).to_contain_text('88 threads')
    updated = updated.replace('release: 1.15s', 'release: 1.35s')
    weave('#code').fill(updated)
    weave('#apply').click()
    assert p.evaluate('mleko.engine.current.routes.release') == 1.35
    weave('#timeline').press('Home')
    weave('#timeline').press('ArrowRight')
    p.wait_for_function("() => mleko.source.includes('place(pearls,')")
    p.click('[data-view=stage]')
    assert p.evaluate('mleko.filename') == 'Double.mleko'
    p.click('#imports')
    inspect(dep, custom)
    inspect('Taffeta.mleko', silk)
    inspect('Double.mleko', p.evaluate('mleko.source'))
    p.click('#moduleClose')

    # Each invalid selection must leave the entire accepted score intact.
    p.evaluate('window.accepted = mleko.engine.current; window.acceptedCode = mleko.source; void 0')
    reject(batch[:2] + [upload('Taffeta.mleko', silk.replace('bind silk.width', 'bind song.width'))],
           'Taffeta.mleko:')
    assert 'Expected Fabric, found Track' in rejected[-1]
    reject([batch[1]], 'Missing import ' + dep)
    reject([batch[0], batch[2]], 'Select one main score')
    reject([batch[0], batch[0]], 'Duplicate file name')
    reject([upload('Bad.mleko', b'\xff')], 'Invalid UTF-8')
    reject([upload('Large.mleko', b' ' * 524289)], 'exceeds 512 KiB')
    reject([upload(str(i) + '.mleko', ice) for i in range(33)], 'up to 32 files')
    reject([upload(str(i) + '.mleko', b' ' * 500000) for i in range(5)], 'exceed 2 MiB')
    reject([upload('A.mleko', 'score "A" { import stage from "./B.mleko" }'),
            upload('B.mleko', 'score "B" { import stage from "./A.mleko" }')], 'Circular imports')

    # Directory selection strips the container name. Preserve relative paths,
    # including a transitive import back into the parent directory.
    with TemporaryDirectory() as tmp:
        folder = Path(tmp)
        (folder / 'parts').mkdir()
        glass = 'score "Glass" { import stage from "../Ice.mleko" }'
        nested = entry.replace('./Ice.mleko', './parts/Glass.mleko')
        (folder / 'parts/Glass.mleko').write_text(glass)
        (folder / 'Ice.mleko').write_text(ice)
        (folder / 'Root.mleko').write_text(nested)
        (folder / 'ignore.txt').write_bytes(b'\xff')
        p.set_input_files('#folder', folder)
        expect(p.locator('#imports')).to_have_text('4 imports')
    assert p.evaluate('mleko.filename') == 'Root.mleko'
    paths = p.evaluate('mleko.imports.map(link => link.path)')
    assert paths == ['parts/Glass.mleko', 'Ice.mleko', 'Taffeta.mleko', 'Midway.mleko']
    p.click('#imports')
    inspect('parts/Glass.mleko', glass)
    inspect('Ice.mleko', ice)
    inspect('Root.mleko', nested)
    p.click('#moduleClose')
    for width in widths:
        p.set_viewport_size(dict(width=width, height=920))
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
    assert p.evaluate('mleko.engine.wasm === original')
    assert not errors and not requests, (errors, requests)
    print(json.dumps(dict(browser=browser.version, offline=True, moduleIdentity=True,
                          entry='Moire.mleko', dependencyOverride=True, editorRoundTrip=True,
                          downloadExact=True, sessionEdits=True, folder=paths, rejected=rejected,
                          widths=widths, network=requests, errors=errors), indent=2))
