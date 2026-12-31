"""Cross-file scene edits, patch cable confirmation and rejected drafts in the packed player."""
from pathlib import Path
import json
import shutil

from playwright.sync_api import sync_playwright, expect


root = Path(__file__).resolve().parents[1]
main = (root / 'Moire.mleko').read_text()
midway = (root / 'Midway.mleko').read_text()
errors, network = [], []

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
) as browser:
    p = browser.new_page(offline=True, reduced_motion='reduce', viewport=dict(width=1360, height=920))
    p.set_default_timeout(90000)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
    p.on('request', lambda r: network.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    p.set_content((root / 'dist/Mleko.html').read_text())
    p.wait_for_function('() => window.mleko?.points?.length === 9')
    p.evaluate('window.binary=mleko.engine.wasm; window.running=mleko.engine.current; void 0')

    editor = p.locator('#moduleEditor')
    hint = p.locator('#sceneHint')
    target = p.locator('#sceneTarget')
    inspector = p.locator('#sceneInspector')
    timeline = p.locator('#sceneTimeline')
    blocked = p.locator('#sceneBlocked')

    def scene():
        p.click('#sceneMode')
        expect(p.locator('#sceneWorkspace')).to_be_visible()
        expect(blocked).to_be_hidden()
        expect(p.locator('#sceneGlError')).to_be_hidden()

    def cue(section, i):
        return timeline.locator(f'[data-lane="{section}"] [data-cue="{i}"]')

    def number(name, value):
        control = inspector.locator(f'input[aria-label="{name}"]')
        control.fill(str(value))
        control.press('Enter')
        expect(control).to_have_value(str(value))

    def selection():
        return editor.evaluate('el => el.value.slice(el.selectionStart,el.selectionEnd)')

    def running():
        assert p.evaluate('mleko.engine.current===running && mleko.engine.wasm===binary')
        assert p.evaluate('mleko.source') == main

    def scatter_wire(actor):
        p.click('#patchMode')
        wire = p.locator('#patchCables path[data-to="ring.scatter:entity"]')
        expect(wire).to_have_count(1)
        expect(wire).to_have_attribute('data-from', actor)
        scene()

    def confirm(actor):
        expect(hint).to_contain_text('ring.scatter(shards)')
        expect(hint).to_contain_text(actor)
        hint.get_by_role('button', name='Update both').click()
        expect(hint).to_contain_text('Midway.mleko')
        expect(hint).to_contain_text('Moire.mleko')

    p.click('#patchOpen')
    scene()
    cue('buildup', 0).click()
    expect(target).to_have_value('spindle')
    # A real drag changes the override in the entry. The imported morph keeps
    # its original actor, even when the actor in the entry happens to match.
    buildup = cue('buildup', 0)
    p.locator('[data-actor="bloom"]').drag_to(buildup)
    expect(target).to_have_value('bloom')
    inspector.locator('button.scPath').filter(has_text='Override').click()
    overridden = main.replace('buildup: spindle', 'buildup: bloom')
    assert editor.input_value() == overridden and selection() == 'bloom'
    scene()

    # Drag one beat using the displayed scale. This time only the imported
    # file changes. Inspect the selected statement before typing back into it.
    grip = buildup.locator('.scHandle')
    box = grip.bounding_box()
    lane = timeline.locator('[data-lane="buildup"]')
    delta = lane.evaluate('e => e.clientWidth / Number(e.dataset.length)')
    x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x + delta, y, steps=4)
    p.mouse.up()
    expect(inspector.locator('[aria-label="Beats"]')).to_have_value('4')
    p.click('#patchCode')
    retimed = midway.replace('over: 3beat, twist: 0.24', 'over: 4beat, twist: 0.24')
    assert editor.input_value() == retimed
    assert selection().startswith('morph(bloom, over: 4beat, twist: 0.24')
    invalid = retimed.replace('count: 96, spread:', 'count: 2050, spread:')
    editor.fill(invalid)
    p.click('#sceneMode')
    expect(blocked).to_be_visible()
    expect(p.locator('#projectSave')).to_be_disabled()
    running()
    p.click('#sceneRepair')
    assert editor.input_value() == invalid
    assert selection() == '2050'
    corrected = invalid.replace('count: 2050, spread:', 'count: 160, spread:')
    editor.fill(corrected)
    scene()
    cue('drop', 0).click()
    expect(inspector.locator('[aria-label="Members"]')).to_have_value('160')
    expect(p.locator('#sceneBack')).to_be_disabled()

    # Removing a linked swarm requires an explicit cable update. Verify
    # the proposed destination, both physical files and atomic undo.
    cue('drop', 2).click()
    inspector.get_by_role('button', name='Remove pair').click()
    expect(cue('drop', 2)).to_be_visible()
    confirm('halo')
    expect(timeline.locator('[data-lane="drop"] [data-cue]')).to_have_count(1)
    expect(cue('drop', 0)).to_have_attribute('data-kind', 'hold')
    scatter_wire('halo')
    p.click('#sceneBack')
    expect(cue('drop', 2)).to_have_attribute('data-kind', 'reassemble')
    scatter_wire('shards')
    p.click('#patchCode')
    assert editor.input_value() == corrected
    p.click('[data-module="Moire.mleko"]')
    assert editor.input_value() == overridden
    scene()

    # Changing the last reference is distinct from deleting it. Confirm
    # a new member, then inspect the wire after undo and redo across panels.
    cue('drop', 0).click()
    target.select_option('bloom')
    expect(target).to_have_value('shards')
    confirm('bloom')
    expect(target).to_have_value('bloom')
    scatter_wire('bloom')
    p.click('#sceneBack')
    scatter_wire('shards')
    p.click('#sceneForward')
    scatter_wire('bloom')
    p.click('#sceneSettings')
    number('Folds', 7)
    number('Sensitivity', 1.25)
    p.click('#patchCode')
    expected_scene = corrected.replace('into: shards', 'into: bloom').replace(
        'folds: 5', 'folds: 7').replace('sensitivity: 1.32', 'sensitivity: 1.25')
    assert editor.input_value() == expected_scene
    assert 'sensitivity: 1.25' in selection() and 'folds: 7' in selection()
    p.click('[data-module="Moire.mleko"]')
    expected_main = overridden.replace('scatter(shards)', 'scatter(bloom)')
    assert editor.input_value() == expected_main
    running()

    # Apply once and inspect the physical form slots and compiled signal route.
    p.click('#moduleApply')
    p.wait_for_function('text => mleko.source===text', arg=expected_main)
    result = p.evaluate('''() => {
      const plan=mleko.engine.current, {timeline,forms}=plan.swarm;
      const rise=timeline.reactions.buildup.cues[0], drop=timeline.reactions.drop.cues[0];
      return {actor:forms[rise.to].model.name, beats:rise.over, count:drop.flock.count,
              linked:drop.flock.member===plan.routes.scatterTarget, folds:timeline.folds,
              sensitivity:timeline.sensitivity, moduleIdentity:binary===mleko.engine.wasm};
    }''')
    assert result == dict(actor='Corona', beats=4, count=160, linked=True, folds=7,
                          sensitivity=1.25, moduleIdentity=True), result
    assert not errors and not network, (errors, network)
    print(json.dumps(dict(browser=browser.version, offline=True, drag=True, retime=True,
                          protectedDraft=True, removePair=True, relink=True, undo=True, redo=True,
                          applied=result, errors=errors, network=network), indent=2))
