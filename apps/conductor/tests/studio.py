"""Exercise a multi-file edit, compiler diagnostics, stage swap and ZIP recall offline."""
from io import BytesIO
import json
from pathlib import Path
import shutil
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
evidence.mkdir(exist_ok=True)
entry, ice, silk, scene = 'Moire.mleko', 'Ice.mleko', 'Taffeta.mleko', 'Midway.mleko'
original = {name: (root / name).read_text() for name in (entry, ice, silk, scene)}
edited = {
    **original,
    entry: original[entry].replace('lines: 64', 'lines: 72'),
    ice: original[ice].replace('repeats: 5', 'repeats: 4'),
    silk: original[silk].replace('threads: 92', 'threads: 104'),
}
broken = edited[silk].replace('bind silk.width', 'bind song.width')
widths = [320, 390, 446, 650, 768, 900, 1101, 1360]
errors, network = [], []


with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
) as browser:
    page = browser.new_page(offline=True, reduced_motion='reduce', accept_downloads=True,
                            viewport=dict(width=1360, height=920))
    page.set_default_timeout(30000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
    page.on('request', lambda r: network.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    page.set_content((root / 'dist/Mleko.html').read_text())
    page.wait_for_function('() => window.mleko?.points?.length === 9')
    page.evaluate('window.binary = mleko.engine.wasm; window.running = mleko.engine.current; void 0')
    editor = page.locator('#moduleEditor')
    dialog = page.locator('#modules')
    status = page.locator('#moduleStatus')
    save = page.locator('#projectSave')

    def select(path):
        page.click(f'[data-module="{path}"]')
        expect(page.locator('#moduleName')).to_have_text(path)

    def assert_running():
        assert page.evaluate('mleko.engine.wasm === binary && mleko.engine.current === running')
        assert page.evaluate('mleko.source') == original[entry]

    def assert_applied(source, repeats, stage):
        page.wait_for_function('text => mleko.source === text', arg=source)
        assert page.evaluate('''() => {
            const p = mleko.engine.current;
            return [mleko.engine.wasm === binary, mleko.filename, p.rows, p.repeats,
                    p.weave.threads, p.imports.find(i => i.role === 'stage').path];
        }''') == [True, entry, 72, repeats, 104, stage]
        page.wait_for_function('() => mleko.points.length === 9')

    def download_project(expected):
        expect(save).to_be_enabled()
        with page.expect_download() as download:
            save.click()
        assert download.value.suggested_filename.lower().endswith('.zip')
        data = Path(download.value.path()).read_bytes()
        with ZipFile(BytesIO(data)) as archive:
            assert archive.testzip() is None
            assert sorted(archive.namelist()) == sorted(expected)
            for name, text in expected.items():
                assert archive.read(name) == text.encode(), name
        return data

    page.click('#imports')
    expect(dialog).to_be_visible()
    expect(editor).to_have_value(original[entry])
    editor.fill(edited[entry])
    select(ice)
    editor.fill(edited[ice])
    select(silk)
    editor.fill(broken)
    expect(status).to_contain_text('Taffeta.mleko:7:8')
    expect(status).to_contain_text('Expected Fabric, found Track')
    expect(save).to_be_disabled()
    assert_running()

    # Apply from a different file. The compiler points to the actual imported
    # identifier, even though its location in the linked score is different.
    select(entry)
    page.click('#moduleApply')
    expect(editor).to_have_value(broken)
    expect(editor).to_be_focused()
    assert editor.evaluate('e => e.selectionStart') == broken.index('song.width')
    assert_running()
    failure = status.inner_text()
    page.screenshot(path=evidence / 'Diagnostic.png')
    for width in widths:
        page.set_viewport_size(dict(width=width, height=920))
        assert dialog.evaluate('''d => {
            const area = d.querySelector('#moduleEditor').getBoundingClientRect();
            return document.documentElement.scrollWidth <= innerWidth &&
                   d.scrollWidth <= d.clientWidth + 1 &&
                   area.width > 100 && area.left >= 0 && area.right <= innerWidth + 1;
        }'''), width

    editor.fill(edited[silk])
    expect(save).to_be_enabled()
    select(entry)
    expect(editor).to_have_value(edited[entry])
    assert page.text_content('#moduleCode') == edited[entry]
    assert page.locator('#moduleCode .keyword').count() > 0
    page.screenshot(path=evidence / 'Studio.png')
    # Export an unapplied draft. Neither checking nor saving changes playback.
    archive = download_project(edited)
    assert_running()
    page.click('#moduleApply')
    expect(dialog).to_be_visible()
    assert_applied(edited[entry], 4, ice)

    # Role replacement changes only the reference. The override in the parent
    # takes precedence over Lacquer's 108 lines. Ice must drop out of the ZIP.
    lacquer = 'Lacquer.mleko'
    swapped = {name: text for name, text in edited.items() if name != ice}
    swapped[lacquer] = (root / lacquer).read_text()
    swapped[entry] = edited[entry].replace('./Ice.mleko', './Lacquer.mleko')
    select(ice)
    page.select_option('#moduleSwap', value=lacquer)
    assert_applied(edited[entry], 4, ice)
    page.click('#moduleApply')
    assert_applied(swapped[entry], 3, lacquer)
    select(lacquer)
    expect(editor).to_have_value(swapped[lacquer])
    expect(page.locator('#moduleSwap')).to_be_enabled()
    expect(page.locator('#moduleSwap option[value="Ice.mleko"]')).to_have_count(1)
    page.screenshot(path=evidence / 'Swap.png')
    download_project(swapped)
    page.click('#moduleUndo')
    assert_applied(edited[entry], 4, ice)
    select(ice)
    expect(editor).to_have_value(edited[ice])
    page.click('#moduleClose')

    # A local project edit must not overwrite the original score's own tab.
    page.click('[data-score=Ice]')
    assert page.evaluate('mleko.engine.current.repeats') == 5
    assert page.evaluate('mleko.source') == original[ice]
    page.click('[data-score=Moire]')
    assert_applied(edited[entry], 4, ice)
    page.click('[data-score=Ice]')
    page.set_input_files('#file', dict(name='Session.zip', mimeType='application/zip', buffer=archive))
    assert_applied(edited[entry], 4, ice)
    page.click('#imports')
    for name, text in edited.items():
        select(name)
        expect(editor).to_have_value(text)
    download_project(edited)
    assert not errors and not network, (errors, network)
    print(json.dumps(dict(browser=browser.version, offline=True, moduleIdentity=True,
                          changed=[entry, ice, silk], diagnostic=failure, rejectedSafely=True,
                          swap=lacquer, undo=True, isolated=True, zipRoundTrip=True,
                          zipFiles=sorted(edited), swappedFiles=sorted(swapped),
                          widths=widths, network=network, errors=errors), indent=2))
