"""Drive the score hardware offline and verify what the Blood compiler receives."""
import hashlib
import json
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
player = (root / 'dist/Carbon-Conductor.html').read_bytes()
score = (root / 'Conductor.mleko').read_text()
report = dict(playerSHA256=hashlib.sha256(player).hexdigest(), requests=[], errors=[])

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    report['chromium'] = browser.version
    page = browser.new_page(offline=True, viewport=dict(width=1512, height=982),
                            reduced_motion='reduce')
    page.set_default_timeout(18000)
    page.on('pageerror', lambda e: report['errors'].append(str(e.stack or e)))
    page.on('request', lambda r: report['requests'].append(r.url[:100]))
    page.set_content(player.decode())
    js = page.evaluate
    page.wait_for_function("""()=>document.body.classList.contains('withHardware') &&
        window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)""")
    code = page.locator('#ce-code')

    def tab(name):
        page.click(f'.ce-tabs [data-view="{name}"]')

    def key(name):
        return page.locator(f'[data-studio-key="{name}"] button')

    def dial(name):
        return page.locator(f'[data-dial="{name}"] [role=slider]')

    def pad(name):
        return page.locator(f'[data-route="{name}"] [role=button]')

    def check_draft(text):
        expect(code).to_have_value(text)
        expect(page.locator('#ce-apply')).to_be_enabled()
        assert js('mleko.source') == score

    page.click('#edit')
    tab('stems')
    key('stem-deck-1').press('Space')
    key('stem-role-harmony').click()
    check_draft(score)
    assert page.locator('[data-send="7"]').evaluate('el=>el.inert')
    page.locator('[data-send="1"] [role=button]').press('Enter')
    dial('stem-duck').press('ArrowUp')
    old_send = '    sidechain(dusk.harmony, by: dawn.vocals, depth: 0.35)\n'
    new_send = '    sidechain(dusk.harmony, by: dawn.drums, depth: 0.37)\n'
    routed = score.replace(old_send, new_send)
    check_draft(routed)
    key('stem-off').click()
    check_draft(score.replace(old_send, ''))
    page.click('#ce-undo')
    check_draft(routed)

    key('stem-motion-sparks').click()
    key('stem-mute').click()
    key('stem-solo').press('Space')
    dial('stem-gain').press('Shift+ArrowDown')
    dial('stem-depth').press('ArrowUp')
    stems = routed.replace(
        'stem(dusk.harmony, gain: 1, motion: threads, depth: 0.7, mute: false, solo: false)',
        'stem(dusk.harmony, gain: 0.998, motion: sparks, depth: 0.72, mute: true, solo: true)')
    check_draft(stems)

    # The first scene cannot move or be removed. Splitting and rejoining
    # another span should leave the rest of the score byte-for-byte intact.
    tab('scenes')
    key('scene-0').click()
    expect(key('scene-delete')).to_be_disabled()
    expect(page.locator('#ce-scene-beat')).to_be_disabled()
    key('scene-1').click()
    key('scene-add').click()
    check_draft(stems.replace('    scene(8beat,',
        '    scene(6beat, fade: 1beat, vocals: dawn, drums: both, bass: dusk, harmony: rest)\n'
        '    scene(8beat,'))
    key('scene-delete').click()
    check_draft(stems)
    key('scene-1').click()
    pad('scene-vocals-1').press('Space')
    dial('scene-beat').press('ArrowUp')
    dial('scene-fade').press('Shift+ArrowDown')
    scenes = stems.replace('scene(4beat, fade: 1beat, vocals: dawn',
                           'scene(4.25beat, fade: 0.99beat, vocals: dusk')
    check_draft(scenes)
    # A fade spanning the entire slot locks out insertion.
    code.fill(scenes.replace('fade: 0.99beat', 'fade: 3.75beat'))
    expect(key('scene-add')).to_be_disabled()
    page.click('#ce-undo')
    check_draft(scenes)
    expect(key('scene-add')).to_be_enabled()

    tab('conduct')
    key('section-3').click()
    # These cover every source on one part and check that no other rule
    # moves, including comments, when changing the section's arrangement.
    choices = ['dawn', 'dusk', 'both', 'rest', 'auto', 'focus', 'other', 'scene']
    for i, source in enumerate(choices):
        pad(f'conduct-bass-{i}').click()
        check_draft(scenes.replace('bass: focus', 'bass: '+source))
    report['choices'] = choices
    dial('conduct-every').press('ArrowUp')
    dial('conduct-fade').press('ArrowUp')
    dial('conduct-confidence').press('Shift+ArrowUp')
    dial('conduct-priority').press('ArrowDown')
    changed = scenes.replace('bass: focus', 'bass: scene').replace(
        'every: 2beat, fade: 0.5beat, confidence: 0.65',
        'every: 3beat, fade: 0.75beat, confidence: 0.652').replace(
        'arrange(drop, priority: 1', 'arrange(drop, priority: 0.98')
    check_draft(changed)
    page.click('#ce-undo')
    check_draft(changed.replace('arrange(drop, priority: 0.98', 'arrange(drop, priority: 1'))
    page.click('#ce-redo')
    check_draft(changed)

    code.fill(changed.replace('every: 3beat, fade: 0.75beat', 'every: 3beat, fade: 4beat'))
    expect(page.locator('#ce-apply')).to_be_disabled()
    expect(page.locator('#ce-save')).to_be_disabled()
    assert js('mleko.source') == score
    edited = changed.replace('bass: scene', 'bass: other').replace('priority: 0.98', 'priority: 0.74')
    code.fill(edited)
    check_draft(edited)
    expect(dial('conduct-priority')).to_have_attribute('aria-valuenow', '0.74')
    expect(pad('conduct-bass-6')).to_have_attribute('data-lit', '')
    expect(pad('conduct-bass-7')).not_to_have_attribute('data-lit', '')
    page.click('#ce-apply')
    expect(page.locator('#studio')).to_be_hidden()
    assert js('mleko.source') == edited
    report['scoreSHA256'] = hashlib.sha256(edited.encode()).hexdigest()
    report['stem'] = js('mleko.plan.stems[7]')
    report['scene'] = js('mleko.plan.counterpoint.scenes[1]')
    report['conduct'] = js('mleko.plan.conduct')
    assert report['stem'] == dict(deck=1, role='harmony', declared=True, gain=.998,
                                  motion='sparks', depth=.72, mute=True, solo=True, by=1, duck=.37)
    assert report['scene'] == dict(beat=4.25, fade=.99, sources=[1,2,1,3])
    policy = report['conduct']
    assert (policy['every'],policy['fade'],policy['confidence']) == (3,.75,.652)
    assert policy['rules'][3] == dict(section='drop', priority=.74, sources=[6,5,6,4])
    assert not report['requests'] and not report['errors'], report

out = root / 'evidence/conductor-studio.json'
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
print(json.dumps(report,allow_nan=False))
