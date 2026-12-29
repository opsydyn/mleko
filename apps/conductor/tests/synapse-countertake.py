"""Independent control sources with real Chromium audio, Blood/WASM and local SQLite."""
import math

from playwright.sync_api import expect
from synapse_session_browser import root, open_pair, save_source, load, review, exercise


def performance(number):
    lines = [
        'session {',
        '  rate 48000 frames 576000',
        '  base { hz 1000 gain 0 threshold -18 ratio 1 spread 100 }',
    ]
    for phrase in range(3):
        for step in range(49):
            frame = phrase * 192000 + 24000 + step * 3000
            rise = math.sin(math.pi * step / 48)
            if number == 1:
                lines.append(f'  at {frame} gain {2.5 * rise:.2f}')
                lines.append(f'  at {frame} hz {1000 - 760 * rise:.2f}')
                if phrase == 1:
                    lines.append(f'  at {frame} spread {100 - 12 * rise:.2f}')
            elif number == 2:
                lines.append(f'  at {frame} threshold {-18 - 6 * rise:.2f}')
                lines.append(f'  at {frame} ratio {1 + .5 * rise:.2f}')
            elif phrase != 1:
                lines.append(f'  at {frame} spread {100 - 20 * rise:.2f}')
    return '\n'.join(lines + ['}'])


def values(page):
    return page.eval_on_selector_all('#compPassages select', 'els => els.map(e => e.value)')


def run(browser, url, files):
    errors = []
    page = open_pair(browser, url, files, errors)
    sources = [save_source(page, n, performance(n)) for n in range(1, 4)]
    ids = [i for i, _ in sources]
    a, b, c = ids
    expect(page.locator('#compSources input:checked')).to_have_count(3)
    page.click('#compSuggest')
    choices = page.locator('#compPassages select')
    expect(choices).to_have_count(15)
    proposed = values(page)
    print('Proposed lanes', ''.join('ABC'[ids.index(i)] for i in proposed))
    assert proposed == [a, a, b, b, c, a, a, b, b, a, a, a, b, b, c]
    assert page.input_value('#sessionCode') == sources[-1][1]
    expect(page.locator('#sessionTakes option')).to_have_count(3)
    page.mouse.move(0, 0)
    page.eval_on_selector('#reference', 'el => el.scrollTop = 0')
    page.wait_for_timeout(250)
    page.screenshot(path=root / 'dist/Synapse-Countertake.png')

    for selector in ('[aria-label="Play EQ for passage 1"]', '[aria-label="Play Dynamics for passage 1"]',
                     '[aria-label="Play Width for passage 1"]', '[aria-label="Play passage 1"]',
                     '[aria-label="Play transition into passage 2"]', '#compPreview'):
        page.click(selector)
        page.locator('#sessionStatus').filter(has_text='Preview ·').wait_for()
        page.wait_for_timeout(160)
        page.click('#sessionStop')
        assert page.input_value('#sessionCode') == sources[-1][1]
        assert page.is_disabled('#sessionApprove')
    print('Processor solos, passage, join and full preview leave editing and approval untouched')

    # Loading a flat gain changes the estimate for every frequency choice.
    before = choices.nth(0).locator('option:checked').inner_text()
    choices.nth(1).select_option(value=b)
    assert all(' · 50' in s for s in choices.nth(0).locator('option').all_text_contents())
    page.click('#compUndo')
    assert choices.nth(0).locator('option:checked').inner_text() == before

    # A frequency override changes only its own selector and adjacent joins.
    choices.nth(5).select_option(value=c)
    assert values(page) == proposed[:5] + [c] + proposed[6:]
    assert page.is_enabled('#compPassages [data-index="1"][data-key="hz"] input')
    assert page.is_disabled('#compPassages [data-index="1"][data-key="gain"] input')
    page.click('#compUndo')
    assert values(page) == proposed
    page.fill('#sessionSeek', '240000')
    page.click('#compSplit')
    assert values(page) == proposed[:10] + proposed[5:10]
    page.click('#compNext')
    assert values(page) == proposed[-5:]
    page.click('#compPrev')
    page.click('#compUndo')
    assert values(page) == proposed
    choices.nth(5).select_option(value=c)
    page.click('#compReset')
    assert values(page) == proposed
    choices.nth(5).select_option(value=c)
    expected = values(page)
    for key, ms in [('hz', '35'), ('spread', '80')]:
        control = page.locator(f'#compPassages [data-index="1"][data-key="{key}"] input')
        control.fill(ms)
        control.press('Tab')
    print('Independent override, undo, split, pagination and reset passed')
    page.click('#compUse')
    expect(page.locator('#sessionTakes option')).to_have_count(4)
    page.locator('#sessionDownload:enabled').wait_for()
    master_id = page.input_value('#sessionTakes')
    assert master_id and master_id not in ids
    master = page.input_value('#sessionCode')
    for event in ('at 96000 gain 2.5', 'at 96000 hz 240', 'at 96000 threshold -24',
                  'at 96000 ratio 1.5', 'at 96000 spread 80', 'at 288000 spread 88',
                  'at 288000 gain 2.5', 'at 480000 hz 240'):
        assert event in master, event
    assert 'at 288000 hz 240' not in master
    assert all(master != score for _, score in sources)
    for (_, score), name in zip(sources + [(master_id, master)], ['A', 'B', 'C', 'Master']):
        (root / 'dist' / f'Countertake-{name}.mleko').write_text(score+'\n')
    review(page, master, 'at 96000 gain 2.5', 'at 96000 gain 1.25')
    for source, original in sources:
        load(page, source, original)
        assert page.is_disabled('#sessionRemove')
    page.close()

    page = open_pair(browser, url, files, errors)
    expect(page.locator('#sessionTakes option')).to_have_count(4)
    load(page, master_id, master)
    assert values(page) == expected
    for key, ms in [('hz', '35'), ('spread', '80')]:
        assert page.input_value(f'#compPassages [data-index="1"][data-key="{key}"] input') == ms
    assert page.is_disabled('#sessionApprove')
    page.set_viewport_size(dict(width=390, height=844))
    page.wait_for_timeout(300)
    assert page.evaluate("document.querySelector('#reference').scrollWidth<=document.querySelector('#reference').clientWidth+1")
    assert page.eval_on_selector_all('#compPassages article', 'els => els.every(e => e.scrollWidth <= e.clientWidth+1)')
    assert not errors, errors
    print('Originals intact, independent joins and choices restored on reopen, narrow layout passed')


exercise('Countertake', run)
