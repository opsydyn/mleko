"""Judgement in Chromium with real AudioContext, loopback server, Blood/WASM and SQLite."""
import json
from playwright.sync_api import expect
from synapse_session_browser import root, performance, open_pair, save_source, load, review, exercise


def download(page, selector):
    with page.expect_download() as event:
        page.click(selector)
    return event.value.path().read_text()


def run(browser, url, files):
    errors = []
    page = open_pair(browser, url, files, errors)
    page.set_viewport_size(dict(width=1600, height=1450))
    sources = [save_source(page, n, performance(n)) for n in range(1, 4)]
    for (_, text), tag in zip(sources, 'ABC'):
        (root / 'dist' / f'Judgement-{tag}.mleko').write_text(text+'\n')
    page.click('#compSuggest')
    expect(page.locator('#jdRun')).to_be_visible()
    expect(page.locator('#jdRun')).to_be_enabled()
    page.click('#jdRun')
    page.locator('#jdRun:visible').wait_for(timeout=90000)
    print(page.inner_text('#jdStatus'), errors)
    expect(page.locator('#jdRows button')).to_have_count(5)
    assert page.input_value('#sessionCode') == sources[-1][1]
    assert page.is_disabled('#sessionApprove')
    expect(page.locator('#sessionTakes option')).to_have_count(3)
    report = download(page, '#jdReport')
    info = json.loads(report)
    assert all(i not in report for i, _ in sources) and '.wav' not in report
    assert info['matched'] == 3 and not info['fallback']
    rows = info['proposals']
    print([(r['name'], r['fit']) for r in rows], 'dry', info['dry']['fit'])
    assert len(rows) == info['rules']['renders'] == 5
    assert all(r['evidence']['peak'] <= -info['headroom'] for r in rows)
    assert rows[0]['fit'] > rows[-1]['fit']
    assert all(a['fit'] >= b['fit'] for a, b in zip(rows, rows[1:]))
    assert info['improved'] == (rows[0]['fit'] > info['dry']['fit'])
    (root / 'dist/Judgement-Report.json').write_text(report)
    page.mouse.move(0, 0)
    page.eval_on_selector('#reference', 'el => el.scrollTop = 0')
    page.wait_for_timeout(250)
    page.screenshot(path=root / 'dist/Synapse-Judgement.png')

    # Loop actual cached master samples, original and reference on one clock.
    for key in ['Wet', 'Mix', 'Ref', 'Wet']:
        page.click('#jd'+key)
        page.wait_for_timeout(150)
        assert page.get_attribute('#jd'+key, 'aria-pressed') == 'true'
    page.select_option('#jdCue', index=1)
    assert page.is_disabled('#jdStop')
    page.click('#jdWet')
    page.click('#jdMatch')
    page.click('#jdStop')
    assert page.input_value('#sessionCode') == sources[-1][1]
    assert page.is_disabled('#sessionApprove')
    print('Audition switches and approval isolation passed')
    # A solo proposal is an editable copy and can be undone before saving.
    page.locator('#jdRows button').filter(has_text='Pass 1').click()
    page.click('#jdUse')
    assert page.input_value('#sessionCode') == sources[0][1]
    page.click('#sessionUndo')
    assert page.input_value('#sessionCode') == sources[-1][1]
    # Adopting a combined proposal does not silently save or approve.
    active = page.locator('#jdRows button').filter(has_text='Soft compression')
    active.click()
    proposed = download(page, '#jdDownload')
    page.click('#jdUse')
    assert page.is_hidden('#jdResults')
    assert page.input_value('#sessionCode') == sources[-1][1]
    expect(page.locator('#sessionTakes option')).to_have_count(3)
    page.click('#compUse')
    expect(page.locator('#sessionTakes option')).to_have_count(4)
    master = page.input_value('#sessionCode')
    master_id = page.input_value('#sessionTakes')
    assert master.strip() == proposed.strip()
    (root / 'dist/Judgement-Master.mleko').write_text(proposed)
    review(page, master, 'at 96000 gain 2.5', 'at 96000 gain 1.25')
    for source, text in sources:
        load(page, source, text)
        assert page.is_disabled('#sessionRemove')
    load(page, master_id, master)
    # Cancel during a measured pass after the local server has counted the run.
    page.click('#jdRun')
    page.locator('#jdStatus').filter(has_text='Measuring').wait_for()
    page.click('#jdCancel')
    expect(page.locator('#jdStatus')).to_contain_text('cancelled')
    assert page.is_hidden('#jdResults')
    assert page.input_value('#sessionCode') == master
    expect(page.locator('#sessionTakes option')).to_have_count(4)
    print('Cancellation and source protection passed')

    # A new set of priorities should govern the next run. The compiler
    # rejects invalid sums before the old policy or editable lanes change.
    page.click('#leavePair')
    page.click('#edit')
    src = page.input_value('#code')
    page.fill('#code', src.replace('spectrum 30', 'spectrum 20'))
    page.click('#apply')
    assert page.is_visible('#editor') and page.inner_text('#issue')
    page.fill('#code', src.replace('renders 5', 'renders 2').replace('spectrum 30', 'spectrum 20').replace('stereo 20','stereo 30'))
    page.click('#apply')
    page.click('#compare')
    page.click('#jdRun')
    expect(page.locator('#jdRows button')).to_have_count(2, timeout=90000)
    again = json.loads(download(page, '#jdReport'))
    assert again['rules']['stereo'] == 30 and again['rules']['spectrum'] == 20
    page.set_viewport_size(dict(width=390, height=844))
    page.wait_for_timeout(200)
    assert page.eval_on_selector('#reference','el => el.scrollWidth <= el.clientWidth + 1')
    lane = page.locator('#compPassages select').first
    lane.select_option(index=0 if lane.evaluate('e => e.selectedIndex') else 1)
    expect(page.locator('#jdResults')).to_be_hidden()
    page.click('#leavePair')
    page.click('#edit')
    page.fill('#code', page.input_value('#code').replace('similarity 68', 'similarity 70'))
    page.click('#apply')
    page.click('#compare')
    assert page.is_disabled('#jdRun')
    assert 'compare the audio again' in page.inner_text('#jdStatus')
    assert not errors, errors
    print('Changed DSL, responsive comparison and result invalidation passed')


exercise('Judgement', run)
