"""Rehearse agent events on an unapplied Moiré scene with the packed player."""
from io import BytesIO
import json
from pathlib import Path
import shutil
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
evidence.mkdir(exist_ok=True)
original = (root / 'Midway.mleko').read_text()
draft = original.replace('count: 96, spread:', 'count: 144, spread:')
assert draft != original
events = [
    dict(at=0, agent='Planner', event='start'),
    dict(at=5, agent='Builder', event='tool'),
    dict(at=17, agent='Inspector', event='tool'),
    dict(at=29, agent='Reviewer', event='finish'),
]
errors, network = [], []

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
) as browser:
    p = browser.new_page(offline=True, reduced_motion='reduce', accept_downloads=True,
                         viewport=dict(width=1360, height=920))
    p.set_default_timeout(90000)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
    p.on('request', lambda r: network.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    p.set_content((root / 'dist/Mleko.html').read_text())
    p.wait_for_function('() => window.mleko?.points?.length === 9 && !!mleko.agents')
    p.evaluate('''() => {
        window.live = mleko.engine.current;
        window.sourceBefore = mleko.source;
        window.wasmBefore = mleko.engine.wasm;
    }''')

    def unchanged():
        assert p.evaluate('''mleko.engine.current === live && mleko.engine.wasm === wasmBefore &&
            mleko.source === sourceBefore &&
            live.swarm.timeline.reactions.drop.cues[0].flock.count === 96''')

    def pose():
        expect(p.locator('#sceneGlError')).to_be_hidden()
        return json.loads(p.locator('#scenePreview').get_attribute('data-pose'))

    def seek(beat):
        ruler.fill(str(beat))
        expect(toggle).to_have_attribute('aria-label', 'Play preview')
        return pose()

    def upload(contents):
        p.set_input_files('#agentFile', dict(name='run.json', mimeType='application/json', buffer=contents))

    def refusal(script, arg):
        # The public API returns synchronous errors before changing the schedule.
        return p.evaluate('''x => {
            try { mleko.agents[x.name](x.arg); return null; }
            catch (e) { return e.message; }
        }''', dict(name=script, arg=arg))

    assert 'Open' in refusal('load', events)
    p.click('#imports')
    p.click('[data-module="Midway.mleko"]')
    editor = p.locator('#moduleEditor')
    expect(editor).to_have_value(original)
    editor.fill(draft)
    expect(p.locator('#moduleApply')).to_be_enabled()
    p.click('#sceneMode')
    p.click('#sceneAgents')
    ruler, toggle = p.locator('#sceneSeek'), p.locator('#scenePlay')
    label = p.locator('#agentNow')
    hint = p.locator('#sceneHint')
    upload(json.dumps(events).encode())
    expect(label).to_contain_text('Planner')
    expect(ruler).to_have_attribute('max', '35')
    expect(p.locator('.scEvent')).to_have_count(4)
    start = seek(1.5)
    assert start['phase'] == 0.5 and start['to'] == 'spindle'
    p.locator('.scEvent[data-at="5"]').click()
    expect(ruler).to_have_value('5')
    expect(label).to_contain_text('Builder')
    assert pose()['flight'] == 0
    burst = seek(5.75)
    assert burst['kind'] == 'explode' and burst['member'] == 'shards'
    assert burst['flight'] == 0.875 and burst['count'] == 144
    assert burst['from'] == 'spindle'
    expect(p.locator('[data-lane="drop"] #sceneNeedle')).to_be_visible()
    unchanged()
    p.screenshot(path=evidence / 'SceneAgents.png')

    # Invalid files and messages preserve both the last event run and the draft.
    rejected = []
    for invalid, expected in [
        (json.dumps([{**events[0], 'at': 1}]).encode(), 'beat 0'),
        (json.dumps([{**events[0], 'event': 'constructor'}]).encode(), 'start, tool'),
        (b' ' * 131073, '128 KiB'),
    ]:
        upload(invalid)
        expect(hint).to_contain_text(expected)
        rejected.append(hint.inner_text())
        assert pose() == burst
    assert 'name' in refusal('emit', dict(agent=' ', event='start'))
    assert 'increase' in refusal('load', [events[0], events[0]])
    expect(label).to_contain_text('Builder')
    expect(ruler).to_have_value('5.75')
    assert pose() == burst
    assert seek(8)['flight'] == 1
    assert seek(14.5)['flight'] == 0.5
    assert seek(17)['from'] == 'halo'
    expect(label).to_contain_text('Inspector')
    final = seek(33)
    expect(label).to_contain_text('Reviewer')
    assert final['abstract'] == 0.96 and final['to'] == 'bloom'
    assert seek(5.75) == burst
    unchanged()

    # A supplied run may compress a long drop into the interval before finish.
    compact = [
        dict(at=0, agent='Local', event='tool'),
        dict(at=5.75, agent='Check', event='finish'),
    ]
    assert p.evaluate('run => mleko.agents.load(run)', compact) == 2
    expect(label).to_contain_text('Local')
    expect(ruler).to_have_attribute('max', '11.75')
    assert seek(0.375)['flight'] == 0.875
    p.evaluate("mleko.agents.emit({agent:'Worker', event:'tool'})")
    expect(label).to_contain_text('Worker')
    expect(p.locator('.scEvent')).to_have_count(1)
    expect(toggle).to_have_attribute('aria-label', 'Pause preview')
    p.wait_for_function('() => +document.querySelector("#sceneSeek").value > 0.01')
    toggle.click()
    expect(toggle).to_have_attribute('aria-label', 'Play preview')
    paused = ruler.input_value()
    p.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    assert ruler.input_value() == paused
    toggle.click()
    p.wait_for_function('value => document.querySelector("#sceneSeek").value !== value', arg=paused)
    toggle.click()
    expect(toggle).to_have_attribute('aria-label', 'Play preview')
    assert seek(0.75)['flight'] == 0.875
    assert pose()['from'] == 'halo'
    unchanged()

    # The trace never becomes an imported score or changes any existing edit.
    with p.expect_download() as save:
        p.click('#projectSave')
    with ZipFile(BytesIO(Path(save.value.path()).read_bytes())) as project:
        assert sorted(project.namelist()) == ['Ice.mleko', 'Midway.mleko', 'Moire.mleko', 'Taffeta.mleko']
        for name in project.namelist():
            assert project.read(name) == (draft.encode() if name == 'Midway.mleko' else (root / name).read_bytes())
    p.click('#patchCode')
    expect(editor).to_have_value(draft)
    unchanged()
    assert not errors and not network, (errors, network)
    print(json.dumps(dict(browser=browser.version, offline=True, localJson=True, events=events,
                          burst=burst, rejected=rejected, load=True, emit=True, pauseResume=True,
                          draftPreserved=True, planPreserved=True, errors=errors, network=network), indent=2))
