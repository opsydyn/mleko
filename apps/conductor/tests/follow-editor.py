"""Exercise the standalone Follow inspector, timing, source editing and draft boundaries."""

from io import BytesIO
import json
from pathlib import Path
import re
import shutil
import sys
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[1]
proof = root / 'evidence'
proof.mkdir(exist_ok=True)
original = (root / 'Echo.mleko').read_text()
report, errors, network = {}, [], []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
) as browser:
    desktop = dict(width=1520, height=1120)
    page = browser.new_page(offline=True, viewport=desktop, accept_downloads=True)
    page.set_default_timeout(120000)
    expect.set_options(timeout=90000)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda m: errors.append(m.text[:300]) if m.type == 'error' else None)
    page.on('request', lambda r: network.append(r.url[:100]) if r.url.startswith(('http:', 'https:')) else None)
    page.set_content((root / 'dist/Echo.html').read_text())
    ev = page.evaluate
    page.wait_for_function("() => !!window.mleko?.modulation && mleko.points.length === 9")

    def el(name):
        return page.locator('#' + name)

    def click(name):
        el(name).click()

    def snap(name):
        page.mouse.move(2, 2)
        page.wait_for_timeout(300)
        page.screenshot(path=proof / ('Echo' + name + '.png'))
        print(name, file=sys.stderr, flush=True)

    def active(name):
        expect(el(name)).to_have_attribute('aria-pressed', 'true')

    def set_number(name, value):
        el(name).fill(str(value))
        el(name).press('Enter')

    def pose():
        expect(el('sceneBlocked')).to_be_hidden()
        expect(el('sceneGlError')).to_be_hidden()
        return json.loads(el('scenePreview').get_attribute('data-pose'))

    editor = el('moduleEditor')

    def source(text, marker):
        editor.fill(text)
        editor.evaluate('(e,s)=>{let i=e.value.indexOf(s);e.setSelectionRange(i,i)}', marker)
        click('sceneMode')
        expect(el('sceneBlocked')).to_be_hidden()

    active('rfFollow')
    config = report['limits'] = ev('mleko.engine.current.refrain.follow')
    pairs = ev('mleko.engine.refrains()')
    assert pairs and all(m.get('alignment') for m in pairs)
    assert len(pairs) == el('rfMatch').locator('option').count()
    report['returns'] = len(pairs)
    # Inspect every return in the short demo. Verify UI readings against the
    # compiled schedule and the recall actually used by the WebGL renderer.
    report['comparison'] = []
    for i, match in enumerate(pairs):
        el('rfMatch').select_option(str(i))
        alignment = match['alignment']
        assert len(alignment['times']) == match['beats'] + 1
        assert el('rfBeatMap').locator('path').count() == 4 + 3 * len(alignment['times'])
        for name in ('tempo', 'transpose', 'arrangement'):
            badge = page.locator('.rfReadings [data-input="' + name + '"]')
            assert abs(float(badge.get_attribute('data-value')) - alignment[name]) < 1e-9
        click('rfOriginal')
        active('rfOriginal')
        click('rfReturn')
        active('rfReturn')
        recall = pose()['recall']
        assert abs(recall['phase'] - 0.5) < 1e-6
        assert abs(recall['sourceBeat'] - match['from'] - match['beats'] / 2) < 1e-6
        assert abs(float(el('sceneSeek').input_value()) - alignment['midpoint']) < 0.001
        # Regions reflect actual seconds, including fractional target beats.
        chip = page.locator('.rfReturn[data-match="' + str(i) + '"]')
        duration = ev('mleko.engine.recordingDuration')
        width = float(chip.evaluate("e=>parseFloat(e.style.width)"))
        assert abs(width - (match['end'] - match['start']) * 100 / duration) < 0.0001
        report['comparison'].append(dict(start=match['start'], end=match['end'],
                                         phase=recall['phase'], sourceBeat=recall['sourceBeat']))
    # Pick the visit with the clearest local time change for the overview.
    picked = max(range(len(pairs)), key=lambda i: abs(pairs[i]['alignment']['tempo']))
    el('rfMatch').select_option(str(picked))
    snap('Editor')
    widths = report['widths'] = [320, 390, 735, 768, 940, 1024, 1200, 1440]
    for tab in ['rfFollow', 'rfEvolve', 'rfSettings']:
        click(tab)
        for width in widths:
            page.set_viewport_size(dict(width=width, height=844))
            borders = ev("""()=>['modules','sceneWorkspace','sceneTransport','sceneInspector','genreBar']
                .map(id=>{ const e=document.getElementById(id);return e.scrollWidth-e.clientWidth; })""")
            assert max(borders) <= 1, (tab, width, borders)
            if width == 390 and tab == 'rfFollow':
                el('sceneWorkspace').evaluate('e=>e.scrollTop=0')
                snap('Phone')
        page.set_viewport_size(desktop)

    click('rfFollow')
    # Invalid edits are atomic. A valid edit uses the exact typed slot and
    # supports history in both directions without mutating the playing score.
    set_number('rfKey', 7)
    expect(el('sceneHint')).to_have_class(re.compile('scError'))
    assert int(el('rfKey').input_value()) == config['key']
    key = 5 if config['key'] == 6 else 6
    set_number('rfKey', key)
    assert int(el('rfKey').input_value()) == key
    click('sceneBack')
    assert int(el('rfKey').input_value()) == config['key']
    click('sceneForward')
    click('rfSource')
    changed = re.sub(r'(follow\([^)]*?\bkey:\s*)\d+', lambda m: m[1] + str(key), original)
    assert editor.input_value() == changed
    selected = editor.evaluate('e=>e.value.slice(e.selectionStart,e.selectionEnd)')
    assert selected.startswith('follow(') and selected.endswith(')')
    assert str(key) + 'st' in el('moduleCode').locator('.number').all_text_contents()
    assert 'follow' in el('moduleCode').locator('.keyword').all_text_contents()
    editor.evaluate('e=>e.scrollTop-=130')
    snap('Source')
    amount = 0.83 if config['arrangement'] != 0.83 else 0.77
    revised = re.sub(r'(follow\([^)]*?\barrangement:\s*)[\d.]+', lambda m: m[1] + str(amount), changed)
    source(revised, 'arrangement:')
    active('rfFollow')
    assert float(el('rfArrangement').input_value()) == amount
    assert ev('mleko.engine.current.refrain.follow') == config
    click('rfDisableFollow')
    expect(el('rfEnableFollow')).to_be_visible()
    click('rfEnableFollow')
    active('rfFollow')
    click('sceneBack')
    click('sceneBack')
    active('rfFollow')
    assert float(el('rfArrangement').input_value()) == amount
    click('rfEvolve')
    # Reveal a rule using one of the new alignment inputs. The coefficient can
    # be changed in Motion and the physical source stays inspectable in Code.
    target = re.search(r'(\w+)\s*<-\s*([^\n]*?)\b(transpose|tempo|arrangement)\s*\*\s*([\d.]+)', revised)
    assert target
    name, term = target[1].capitalize(), target[3]
    click('ev' + name)
    el('sceneInspector').evaluate('e=>e.scrollTop=0')
    snap('Rules')
    value = 0.17 if float(target[4]) != 0.17 else 0.2
    set_number('evCoeff-' + term, value)
    click('rfSource')
    physical = editor.input_value()
    assert re.search(r'\b' + term + r'\s*\*\s*' + re.escape(str(value)), physical)
    with page.expect_download() as downloaded:
        click('projectSave')
    with ZipFile(BytesIO(downloaded.value.path().read_bytes())) as archive:
        assert archive.read('Echo.mleko').decode() == physical
        for f in archive.namelist():
            if f != 'Echo.mleko':
                assert archive.read(f) == (root / f).read_bytes()
    assert ev('mleko.source') == original
    click('moduleApply')
    page.wait_for_function('text=>mleko.source===text', arg=physical)
    assert ev('mleko.engine.current.refrain.follow') == {**config, 'key': key, 'arrangement': amount}
    assert not errors and not network, (errors, network)
    report.update(browser=browser.version, errors=errors, network=network, undoRedo=True,
                  typedEditing=True, draftIsolation=True, apply=True, zipExport=True)
    print(json.dumps(report, indent=2))
