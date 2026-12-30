"""Synapse Comp integration with real Chromium audio and offline rules."""
import math

from playwright.sync_api import expect
from synapse_session_browser import root, open_pair, save_source, load, review, exercise


def performance(first):
    """Each take has unique gestures well inside its own four-second passages."""
    lines = [
        'session {',
        '  rate 48000 frames 576000',
        '  base { hz 1000 gain 0 threshold -18 ratio 1 spread 100 }',
    ]
    for phrase in ([0, 2] if first else [1]):
        # Avoid the first and last half-second so the joins can move freely.
        for step in range(49):
            frame = phrase * 192000 + 24000 + step * 3000
            rise = math.sin(math.pi * step / 48)
            if first:
                lines.append(f'  at {frame} gain {1.75 * rise:.2f}')
                lines.append(f'  at {frame} hz {1000 - 800 * rise:.2f}')
            else:
                lines.append(f'  at {frame} spread {100 + 14 * rise:.2f}')
                lines.append(f'  at {frame} ratio {1 + .6 * rise:.2f}')
    return '\n'.join(lines + ['}'])


def run(browser, url, files):
    errors = []
    page = open_pair(browser, url, files, errors)
    left, first = save_source(page, 1, performance(True))
    right, second = save_source(page, 2, performance(False))
    assert left and right and left != right
    expect(page.locator('#compSources input:checked')).to_have_count(2)
    page.click('#compSuggest')
    choices = page.locator('#compPassages select')
    expect(choices).to_have_count(3)
    page.locator('#compUse:enabled').wait_for()
    expected = [left, right, left]
    proposed = choices.evaluate_all('els => els.map(e => e.value)')
    assert all(source in (left, right) for source in proposed)
    assert page.input_value('#sessionCode') == second
    assert page.locator('#sessionTakes option').count() == 2
    assert proposed==expected,proposed
    print('Agent passage proposals', ['A' if i == left else 'B' for i in proposed])

    # Capture the actual recommendation before exercising the manual overrides.
    page.mouse.move(0, 0)
    page.eval_on_selector('#reference', 'el => el.scrollTop = 0')
    page.wait_for_timeout(250)
    page.screenshot(path=root / 'dist/Synapse-Comp.png')
    # Source and join previews must leave the editor and its approval intact.
    for selector in ('[aria-label="Play source passage 2"]','[aria-label="Play transition into passage 2"]','#compPreview'):
        page.click(selector)
        page.locator('#sessionStatus').filter(has_text='Preview ·').wait_for()
        page.wait_for_timeout(180)
        page.click('#sessionStop')
        assert page.input_value('#sessionCode')==second
        assert page.is_disabled('#sessionApprove')
    choices.nth(1).select_option(value=left)
    assert page.is_disabled('#compUse')
    page.click('#compReset')
    expect(page.locator('#compUse')).to_be_enabled()
    page.fill('#sessionSeek','240000')
    page.click('#compSplit')
    expect(choices).to_have_count(4)
    assert choices.nth(1).input_value()==choices.nth(2).input_value()==right
    page.click('#compSuggest')
    expect(choices).to_have_count(3)
    page.fill('[aria-label="Passage 2 incoming transition in milliseconds"]','80')
    page.press('[aria-label="Passage 2 incoming transition in milliseconds"]','Tab')
    print('Previews, override, split and reset passed')
    for i, source in enumerate(expected):
        if choices.nth(i).input_value() != source:
            choices.nth(i).select_option(value=source)
    assert choices.evaluate_all('els => els.map(e => e.value)') == expected
    page.click('#compUse')
    expect(page.locator('#sessionTakes option')).to_have_count(3)
    page.locator('#sessionDownload:enabled').wait_for()
    master_id = page.input_value('#sessionTakes')
    assert master_id and master_id not in (left, right)
    master = page.input_value('#sessionCode')
    for event in ('at 96000 gain 1.75', 'at 288000 spread 114', 'at 480000 gain 1.75'):
        assert event in master, event
    assert master != first and master != second
    (root / 'dist' / 'Comp-Master.mleko').write_text(master+'\n')
    (root / 'dist' / 'Comp-A.mleko').write_text(first+'\n')
    (root / 'dist' / 'Comp-B.mleko').write_text(second+'\n')
    review(page, master, 'at 96000 gain 1.75', 'at 96000 gain 1.25')
    load(page, left, first)
    assert page.is_disabled('#sessionRemove')
    load(page, right, second)
    assert page.is_disabled('#sessionRemove')
    page.close()

    page = open_pair(browser, url, files, errors)
    expect(page.locator('#sessionTakes option')).to_have_count(3)
    load(page, master_id, master)
    choices = page.locator('#compPassages select')
    expect(choices).to_have_count(3)
    assert choices.evaluate_all('els => els.map(e => e.value)') == expected
    assert page.is_disabled('#sessionApprove')
    page.set_viewport_size(dict(width=390, height=844))
    page.wait_for_timeout(300)
    assert page.evaluate("document.querySelector('#reference').scrollWidth<=document.querySelector('#reference').clientWidth+1")
    assert not errors, errors
    print('Both original scores intact, source choices restored on reopen, narrow layout passed')


exercise('Comp', run)
