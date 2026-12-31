"""Keep the Stage track running across a project edit. Check real ZIP handoff."""
from io import BytesIO
from pathlib import Path
import json
import shutil
from zipfile import ZipFile, ZIP_DEFLATED

from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
evidence.mkdir(exist_ok=True)
entry = (root / 'Moire.mleko').read_text()
ice = (root / 'Ice.mleko').read_text()
errors, network = [], []


def pack(files):
    blob = BytesIO()
    with ZipFile(blob, 'w', compression=ZIP_DEFLATED) as z:
        for path, code in files.items():
            z.writestr(path, code.encode())
    return dict(name='Original.zip', mimeType='application/zip', buffer=blob.getvalue())


with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
) as browser:
    p = browser.new_page(offline=True, reduced_motion='reduce', accept_downloads=True,
                         viewport=dict(width=1360, height=920))
    p.set_default_timeout(30000)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
    p.on('request', lambda r: network.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    p.set_content((root / 'dist/Mleko.html').read_text())
    p.wait_for_function('() => window.mleko?.points?.length === 9')
    play = p.frame_locator('#stage').locator('#play')
    play.evaluate('''() => {
        window.starts = 0; window.stops = 0;
        const proto = AudioBufferSourceNode.prototype;
        const {start, stop} = proto;
        proto.start = function(...args) {
            if (this.loop) { window.starts++; window.clock = this.context; }
            return start.apply(this,args);
        };
        proto.stop = function(...args) {
            if (this.loop) window.stops++;
            return stop.apply(this,args);
        };
    }''')
    p.click('#imports')
    play.click()
    expect(play).to_have_attribute('aria-pressed', 'true')
    start = play.evaluate('() => clock.currentTime')
    text = p.locator('#moduleEditor')
    # Type an error, dismiss, try to switch examples. Keep the edit and the
    # last good program, then discard the draft explicitly.
    text.fill(entry.replace('lines: 64', 'lines: 164'))
    expect(p.locator('#moduleStatus')).to_have_attribute('data-state', 'bad')
    p.click('#moduleClose')
    p.click('[data-score=Ice]')
    expect(p.locator('#modules')).to_be_visible()
    assert p.evaluate('mleko.source') == entry
    assert 'lines: 164' in text.input_value()
    p.click('#moduleReset')
    expect(text).to_have_value(entry)
    p.click('[data-module="Ice.mleko"]')
    p.select_option('#moduleSwap', 'Lacquer.mleko')
    text.press('Control+Enter')
    assert p.evaluate('[mleko.engine.current.repeats, mleko.engine.current.rows]') == [3, 64]
    p.click('#moduleUndo')
    assert p.evaluate('mleko.engine.current.repeats') == 5
    p.click('#moduleUndo')
    assert p.evaluate('mleko.engine.current.repeats') == 3
    expect(play).to_have_attribute('aria-pressed', 'true')
    starts, stops, now = play.evaluate('() => [starts, stops, clock.currentTime]')
    assert starts == 1 and stops == 0 and now > start
    play.click()
    p.click('#moduleClose')
    # A missing Ice in a ZIP must fail even though a valid Ice is bundled.
    accepted = p.evaluate('mleko.source')
    p.set_input_files('#file', pack({'Moire.mleko': entry}))
    expect(p.locator('#notice')).to_contain_text('Missing import Ice.mleko')
    assert p.evaluate('mleko.source') == accepted
    # A nested file with mixed endings, accents, and markup keeps its original
    # bytes outside the edited region. Open the saved (stored) ZIP again.
    dep = 'Moiré/parts/Glacé.mleko'
    wrapped = {'Moiré/Moire.mleko': entry.replace('./Ice.mleko', './parts/Glacé.mleko'),
               dep: '\ufeff# Café <b>literal</b>\n' + ice.replace('\n', '\r\n'),
               'Moiré/Midway.mleko': (root/'Midway.mleko').read_text(),
               'Moiré/Taffeta.mleko': (root/'Taffeta.mleko').read_text()}
    p.set_input_files('#file', pack(wrapped))
    p.wait_for_function("() => mleko.filename === 'Moiré/Moire.mleko'")
    p.click('#imports')
    p.click(f'[data-module="{dep}"]')
    expect(p.locator('#moduleCode b')).to_have_count(0)
    text.fill(text.input_value().replace('repeats: 5', 'repeats: 2'))
    wrapped[dep] = wrapped[dep].replace('repeats: 5', 'repeats: 2')
    with p.expect_download() as save:
        text.press('Control+s')
    blob = Path(save.value.path()).read_bytes()
    with ZipFile(BytesIO(blob)) as archive:
        assert set(archive.namelist()) == set(wrapped)
        for path, value in wrapped.items():
            assert archive.read(path) == value.encode(), path
    p.click('#moduleReset')
    p.click('#moduleClose')
    p.set_input_files('#file', dict(name='Portable.zip', mimeType='application/zip', buffer=blob))
    p.wait_for_function('() => mleko.engine.current.repeats === 2')
    assert not errors and not network, (errors, network)
    print(json.dumps(dict(offline=True, browser=browser.version, trackStarts=starts, trackStops=stops,
                          clockAdvanced=now > start, redo=True, draftProtected=True,
                          missingImportRejected=True, nestedByteExact=True, nestedReopen=True,
                          errors=errors, network=network), indent=2))
