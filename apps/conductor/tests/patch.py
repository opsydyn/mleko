"""Exercise the actual Moiré canvas, DSL, WASM plan and saved project offline."""
from io import BytesIO
import json
from pathlib import Path
import shutil
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
evidence.mkdir(exist_ok=True)
entry = 'Moire.mleko'
original = (root / entry).read_text()
dragged = original.replace('ring.scatter(shards) <- strike * 0.85',
                           'ring.scatter(shards) <- pearls.beat')
typed = dragged.replace('ring.scatter(shards) <- pearls.beat',
                        'ring.scatter(shards) <- strike * 0.37')
patched = typed.replace('ring.morph(bloom)', 'ring.morph(halo)')
invalid = patched.replace('ring.scatter(shards) <- strike * 0.37',
                          'ring.scatter(shards) <- halo')
assert len({original, dragged, typed, patched, invalid}) == 5
widths = [320, 390, 768, 1050, 1360]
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
    canvas = page.locator('#patchCanvas')
    editor = page.locator('#moduleEditor')
    save = page.locator('#projectSave')

    def wire(source, target):
        return page.locator(f'path[data-from="{source}"][data-to="{target}"]')

    def port(direction, name):
        return page.locator(f'[data-{direction}="{name}"]')

    def center(button):
        expect(button).to_be_visible()
        box = button.bounding_box()
        return (box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)

    def frame(name):
        page.screenshot(path=evidence / (name + '.png'))

    def runtime():
        # Inspect the actual compiled destination and a deterministic transient
        # at its peak, independently of the muted/reduced-motion Stage preview.
        return page.evaluate('''() => {
            const engine = mleko.engine, plan = engine.current;
            const field = {sideEnergy: 0.25, midEnergy: 0.75, level: 0.125, correlation: 0.5};
            const transient = [{key: 3, time: 2, kind: 'transient'}];
            const m = engine.modulate(2, field, transient);
            return {actor: plan.swarm.forms[plan.routes.morphTarget].model.name,
                    scatter: m.scatter, count: plan.routes.targets.length};
        }''')

    def unchanged():
        assert page.evaluate('mleko.engine.wasm === binary && mleko.engine.current === running')
        assert page.evaluate('mleko.source') == original

    before = runtime()
    assert before == dict(actor='Corona', scatter=0.85, count=8)
    page.click('#patchOpen')
    expect(canvas).to_be_visible()
    expect(wire('strike', 'ring.scatter')).to_have_count(1)
    expect(wire('bloom', 'ring.morph:entity')).to_have_count(1)
    expect(page.locator('[data-node="signal:width"] .jackLabel')).to_have_text('sideEnergy * 2.4')
    expect(page.locator('[data-node="signal:lift"] .jackLabel')).to_have_text('width + level * 0.75')
    # Wait until the embedded Stage has rendered at its new split width.
    page.wait_for_function('''() => {
        const d=document.getElementById('stage').contentDocument;
        const a=d.querySelectorAll('.point');
        return !!mleko.modulation && a.length === 9 &&
          a[0].getBoundingClientRect().left < a[8].getBoundingClientRect().left &&
          a[8].getBoundingClientRect().right < d.documentElement.clientWidth;
    }''')
    page.evaluate('() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))')
    frame('Patch')

    # A pointer drag replaces just the RHS. The stage must not receive the
    # speculative program until all draft files have been explicitly applied.
    start = center(port('out', 'pearls.beat'))
    end = center(port('in', 'ring.scatter'))
    page.mouse.move(*start)
    page.mouse.down()
    page.mouse.move(*end, steps=14)
    page.mouse.up()
    expect(wire('pearls.beat', 'ring.scatter')).to_have_count(1)
    expect(wire('strike', 'ring.scatter')).to_have_count(0)
    unchanged()
    frame('PatchEdit')
    page.click('#patchCode')
    expect(editor).to_have_value(dragged)
    editor.evaluate("""e => {
        const i = e.value.indexOf('bind ring.scatter');
        e.focus();
        e.setSelectionRange(i, e.value.indexOf('\\n', i));
        e.scrollTop = e.scrollHeight;
    }""")
    frame('PatchCode')

    # Switch immediately after typing to exercise pending/debounced validation.
    editor.fill(typed)
    page.click('#patchMode')
    expect(wire('strike', 'ring.scatter')).to_have_count(1)
    expect(wire('pearls.beat', 'ring.scatter')).to_have_count(0)
    port('out', 'halo').click()
    port('in', 'ring.morph:entity').click()
    expect(wire('halo', 'ring.morph:entity')).to_have_count(1)
    expect(wire('bloom', 'ring.morph:entity')).to_have_count(0)
    # The same Entity cannot feed a numeric destination. Keep the two edits
    # already made in the draft and preserve the original running program.
    port('out', 'halo').click()
    hint = page.locator('#patchHint')
    previous_hint = hint.inner_text()
    port('in', 'ring.bend').click()
    expect(hint).to_be_visible()
    expect(hint).not_to_have_text(previous_hint)
    rejection = hint.inner_text()
    assert rejection.strip()
    expect(wire('halo', 'ring.bend')).to_have_count(0)
    expect(wire('lift', 'ring.bend')).to_have_count(1)
    page.click('#patchCode')
    expect(editor).to_have_value(patched)
    unchanged()

    # Invalid typed drafts remain recoverable in the source editor. The
    # canvas cannot write over invalid code or export a stale valid project.
    editor.fill(invalid)
    page.click('#patchMode')
    expect(page.locator('#patchBlocked')).to_be_visible()
    expect(save).to_be_disabled()
    unchanged()
    page.click('#patchCode')
    expect(editor).to_have_value(invalid)
    editor.fill(patched)
    page.click('#patchMode')
    expect(page.locator('#patchBlocked')).to_be_hidden()
    expect(wire('halo', 'ring.morph:entity')).to_have_count(1)
    unchanged()
    page.click('#moduleApply')
    expect(canvas).to_be_visible()
    page.wait_for_function('expected => mleko.source === expected', arg=patched)
    assert page.evaluate('mleko.engine.wasm === binary && mleko.engine.current !== running')
    after = runtime()
    assert after == dict(actor='Orrery', scatter=0.37, count=8)

    # The exact edited entry and only the three reachable dependencies travel
    # in the project. Reopen from a different instrument to exclude stale UI.
    with page.expect_download() as downloaded:
        save.click()
    blob = Path(downloaded.value.path()).read_bytes()
    with ZipFile(BytesIO(blob)) as archive:
        assert archive.testzip() is None
        files = sorted(archive.namelist())
        assert files == ['Ice.mleko', 'Midway.mleko', entry, 'Taffeta.mleko']
        for path in files:
            expected = patched.encode() if path == entry else (root / path).read_bytes()
            assert archive.read(path) == expected, path
    page.click('#moduleClose')
    page.click('[data-score=Ice]')
    assert page.evaluate('mleko.filename') == 'Ice.mleko'
    page.set_input_files('#file', dict(name='Patch.zip', mimeType='application/zip', buffer=blob))
    page.wait_for_function('expected => mleko.source === expected', arg=patched)
    page.click('#patchOpen')
    expect(wire('halo', 'ring.morph:entity')).to_have_count(1)
    expect(wire('strike', 'ring.scatter')).to_have_count(1)
    assert runtime() == after and page.evaluate('mleko.engine.wasm === binary')

    for width in widths:
        page.set_viewport_size(dict(width=width, height=920))
        expect(canvas).to_be_visible()
        assert page.evaluate('''() => {
            const panel = document.querySelector('#modules');
            return document.documentElement.scrollWidth <= innerWidth &&
                   panel.scrollWidth <= panel.clientWidth + 1;
        }'''), width
    assert not errors and not network, (errors, network)
    print(json.dumps(dict(browser=browser.version, offline=True, moduleIdentity=True,
                          drag=True, codeToPatch=True, patchToCode=True, typedRejection=rejection,
                          invalidDraftProtected=True, original=before, applied=after,
                          zipRoundTrip=True, zipFiles=files, widths=widths,
                          network=network, errors=errors), indent=2))
