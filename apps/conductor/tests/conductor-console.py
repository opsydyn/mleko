"""Drive the phrase, key and handoff banks through their public controls."""
import hashlib
import json
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
player = (root / 'dist/Carbon-Conductor.html').read_bytes()
score = (root / 'Conductor.mleko').read_text()
report = dict(playerSHA256=hashlib.sha256(player).hexdigest(), errors=[], requests=[])


def replace(text, before, after):
    # Require an unambiguous edit, including surrounding comments and whitespace.
    assert text.count(before) == 1, before
    return text.replace(before, after)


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
    page.wait_for_function("""()=>document.body.classList.contains('withHardware') &&
        window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)""")
    code = page.locator('#ce-code')

    def tab(name):
        page.click(f'.ce-tabs [data-view="{name}"]')

    def key(name):
        return page.locator(f'[data-console-key="{name}"] button')

    def toggle(name):
        return page.locator(f'[data-action="ce-{name}-enabled"] button')

    def dial(name):
        return page.locator(f'[data-dial="{name}"] [role=slider]')

    def enter(field, value):
        page.fill(field, str(value))
        page.press(field, 'Enter')

    def draft(text):
        expect(code).to_have_value(text)
        expect(page.locator('#ce-apply')).to_be_enabled()
        assert page.evaluate('mleko.source') == score

    page.click('#edit')
    tab('phrases')
    dial('phrase-length').press('ArrowUp')
    dial('phrase-search').press('ArrowDown')
    enter('#ce-phrase-confidence', '0.731')
    expect(dial('phrase-confidence')).to_have_attribute('aria-valuenow', '0.731')
    dial('pair-buildup').press('Shift+ArrowUp')
    dial('pair-drop').press('ArrowDown')
    dial('pair-breakdown').press('ArrowUp')
    phrases = replace(score, 'length: 16beat, search: 32beat, confidence: 0.65',
                      'length: 17beat, search: 31beat, confidence: 0.731')
    phrases = replace(phrases, 'weight: 0.8)', 'weight: 0.802)')
    phrases = replace(phrases, 'weight: 1)', 'weight: 0.98)')
    pairs_end = '    pair(breakdown, weight: 0.77)'
    phrases = replace(phrases, 'weight: 0.75)', 'weight: 0.77)')
    draft(phrases)

    # The new marker remains local until Add. Recall edits the existing token.
    key('cue-deck-1').press('Space')
    key('cue-kind-buildup').click()
    enter('#console-cue-beat', 7)
    draft(phrases)
    key('cue-add').press('Enter')
    first = replace(phrases, pairs_end, pairs_end+'\n    cue(dusk.buildup, at: 7beat)')
    draft(first)
    key('cue-recall-0').click()
    key('cue-kind-breakdown').click()
    enter('#console-cue-beat', 8)
    cue = '    cue(dusk.breakdown, at: 8beat)'
    cued = replace(phrases, pairs_end, pairs_end+'\n'+cue)
    draft(cued)
    key('cue-remove').click()
    draft(phrases)
    page.click('#ce-undo')
    draft(cued)
    page.click('#ce-redo')
    draft(phrases)
    page.click('#ce-undo')
    key('cue-recall-0').click()
    expect(page.locator('#console-cue-beat')).to_have_value('8')
    expect(key('cue-kind-breakdown')).to_have_attribute('aria-pressed', 'true')
    key('cue-new').click()
    draft(cued)

    tab('harmony')
    key('harmony-mode-exact').press('Enter')
    dial('harmony-limit').press('ArrowUp')
    dial('harmony-change').press('ArrowDown')
    dial('harmony-confidence').press('Shift+ArrowUp')
    harmony = '    harmony(mode: exact, limit: 4st, confidence: 0.552, change: 3beat, enabled: true)'
    matched = replace(cued,
        '    harmony(mode: compatible, limit: 3st, confidence: 0.55, change: 4beat, enabled: true)',
        harmony)
    draft(matched)
    key('key-deck-1').click()
    key('key-mode-minor').click()
    key('key-note-Bb').press('Space')
    enter('#console-key-beat', 12)
    draft(matched)
    key('key-add').click()
    note = '    key(dusk, at: 12beat, value: Bb_minor)'
    keyed = replace(matched, harmony, harmony+'\n'+note)
    draft(keyed)
    key('key-recall-0').click()
    for mode in ('none', 'auto'):
        key('key-mode-'+mode).click()
        draft(replace(keyed, note, note.replace('Bb_minor', mode)))
    key('key-remove').click()
    draft(matched)
    page.click('#ce-undo')
    draft(replace(keyed, note, note.replace('Bb_minor', 'auto')))
    # An edit made in the text pane must retarget the controls and their writes.
    keyed = replace(keyed, note, '    key(dawn, at: 9beat, value: Db_major)')
    code.fill(keyed)
    key('key-recall-0').click()
    for name in ('key-note-Db', 'key-mode-major', 'key-deck-0'):
        expect(key(name)).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('#console-key-beat')).to_have_value('9')
    key('key-mode-minor').click()
    keyed = replace(keyed, 'value: Db_major', 'value: Db_minor')
    draft(keyed)

    # Handoff and Counterpoint are mutually exclusive in the Blood compiler.
    # A single Undo must restore the original scenes and remove the new block.
    tab('handoff')
    toggle('handoff').click()
    transfer = """    transition(dawn, to: dusk) {
      anticipate: 32beat
      duration: 16beat
      arrive: drop
      harmony: exact
      tension: gradual
      bass: exchange
      resolve: native_key
      enabled: true
    }
    on transition.tension { scatter: 0.85, pull: 0.92 }
    on transition.resolve { flash: 1, merge: 0.98 }"""
    handoff = replace(keyed, cue, cue+'\n'+transfer)
    handoff = replace(handoff, 'counterpoint(enabled: true)', 'counterpoint(enabled: false)')
    draft(handoff)
    page.click('#ce-undo')
    draft(keyed)
    page.click('#ce-redo')
    draft(handoff)
    dial('handoff-anticipate').press('ArrowDown')
    enter('#ce-handoff-duration', 8)
    key('handoff-arrive-breakdown').press('Space')
    key('handoff-harmony-compatible').click()
    key('handoff-tension-linear').click()
    key('handoff-bass-blend').click()
    key('handoff-resolve-matched_key').click()
    dial('handoff-scatter').press('ArrowDown')
    dial('handoff-pull').press('ArrowUp')
    dial('handoff-flash').press('Shift+ArrowDown')
    enter('#ce-handoff-merge', '0.704')
    tension = '    on transition.tension { scatter: 0.83, pull: 0.94 }'
    resolve = '    on transition.resolve { flash: 0.998, merge: 0.704 }'
    changed = replace(handoff, transfer, """    transition(dawn, to: dusk) {
      anticipate: 31beat
      duration: 8beat
      arrive: breakdown
      harmony: compatible
      tension: linear
      bass: blend
      resolve: matched_key
      enabled: true
    }
""" + tension+'\n'+resolve)
    draft(changed)
    for name, line in [('onTension', tension), ('onResolve', resolve)]:
        key('handoff-'+name).click()
        draft(replace(changed, line+'\n', ''))
        key('handoff-'+name).click()
        draft(changed)
    tab('scenes')
    expect(toggle('scene')).to_have_attribute('aria-pressed', 'false')
    toggle('scene').click()
    scenes = replace(changed, 'counterpoint(enabled: false)', 'counterpoint(enabled: true)')
    draft(replace(scenes, '      enabled: true', '      enabled: false'))
    page.click('#ce-undo')
    tab('handoff')
    draft(changed)

    # Protect the live plan from illegal time ranges, then repair in source.
    code.fill(replace(changed, 'duration: 8beat', 'duration: 32beat'))
    expect(page.locator('#ce-apply')).to_be_disabled()
    expect(page.locator('#ce-save')).to_be_disabled()
    assert page.evaluate('mleko.source') == score
    final = replace(changed, 'anticipate: 31beat', 'anticipate: 24beat')
    final = replace(final, 'arrive: breakdown', 'arrive: buildup')
    final = replace(final, 'search: 31beat', 'search: 25beat')
    code.fill(final)
    draft(final)
    expect(key('handoff-arrive-buildup')).to_have_attribute('aria-pressed', 'true')
    expect(dial('handoff-anticipate')).to_have_attribute('aria-valuenow', '24')
    tab('phrases')
    expect(dial('phrase-search')).to_have_attribute('aria-valuenow', '25')
    with page.expect_download() as download:
        page.click('#ce-save')
    assert download.value.path().read_bytes() == final.encode()
    page.click('#ce-apply')
    expect(page.locator('#studio')).to_be_hidden()
    assert page.evaluate('mleko.source') == final
    assert page.evaluate('!mleko.plan.counterpoint.enabled && mleko.plan.conduct.enabled')
    report['scoreSHA256'] = hashlib.sha256(final.encode()).hexdigest()
    for bank in ('phrase', 'harmony', 'transition'):
        report[bank] = page.evaluate('mleko.plan.'+bank)
    assert report['phrase'] == dict(length=17, search=25, confidence=.731, enabled=True,
        weights=dict(buildup=.802, drop=.98, breakdown=.77),
        cues=[dict(deck=1, kind='breakdown', beat=8)])
    assert report['harmony'] == dict(mode='exact', limit=4, change=3, confidence=.552,
        enabled=True, keys=[dict(deck=0, beat=9, key=13)])
    assert report['transition'] == {
        'from': 0, 'to': 1, 'anticipate': 24, 'duration': 8, 'arrive': 'buildup',
        'harmony': 'compatible', 'tension': 'linear', 'bass': 'blend',
        'resolve': 'matched_key', 'enabled': True,
        'onTension': dict(scatter=.83, pull=.94), 'onResolve': dict(flash=.998, merge=.704),
    }
    assert not report['requests'] and not report['errors'], report

out = root / 'evidence/conductor-console.json'
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
print(json.dumps(report, allow_nan=False))
