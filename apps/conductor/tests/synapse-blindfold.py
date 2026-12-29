"""Chromium ABX integration. Computer responses exercise the UI, never a listening claim."""
import json
import math
from playwright.sync_api import expect
from synapse_session_browser import root, performance, open_pair, save_source, load, exercise


def start(page):
    page.click('#bfStart')
    page.locator('#bfActive').wait_for(timeout=10000)
    assert page.is_visible('#bfBooth')
    assert not page.is_visible('#bfResults')
    assert page.is_disabled('#bfVoteA')
    assert page.inner_text('#bfAnswers') == ''


def abort(page):
    page.click('#bfExit')
    assert not page.is_visible('#bfBooth')
    assert page.inner_text('#bfAnswers') == ''
    assert not page.is_visible('#bfReport')


def master(page):
    page.click('#sessionPlay')
    page.locator('#sessionStop:enabled').wait_for()
    page.wait_for_timeout(850)
    page.click('#sessionStop')
    page.click('#sessionApprove')
    page.click('#bounce')
    page.locator('#masterStatus').filter(has_text='trim').wait_for(timeout=60000)
    page.locator('#bfPin:visible').wait_for()
    page.select_option('#bfTwo', 'master')


def run(browser, url, files):
    errors = []
    page = open_pair(browser, url, files, errors)
    page.on('pageerror', lambda e: print('Error in page', str(e)))
    page.set_viewport_size(dict(width=1440, height=1080))
    expect(page.locator('#bfStart')).to_be_disabled()
    sources = [save_source(page, n, performance(n)) for n in range(1, 4)]
    for (_, text), tag in zip(sources, 'ABC'):
        (root / 'dist' / f'Blindfold-{tag}.mleko').write_text(text+'\n')
    page.click('#compSuggest')
    page.click('#jdRun')
    expect(page.locator('#jdRows button')).to_have_count(5, timeout=90000)
    expect(page.locator('#bfStart')).to_be_enabled()
    page.select_option('#bfTwo', 'pass-0')
    assert page.is_disabled('#sessionApprove')
    print('Generated five real proposals. Source controls ready.')
    page.eval_on_selector('#reference', 'e => e.scrollTop = 0')
    page.mouse.move(0, 0)
    page.screenshot(path=root / 'dist/Synapse-Blindfold-Desk.png')
    start(page)
    print('Running a full randomised 12-trial test')
    for i in range(12):
        assert page.inner_text('#bfCount') == f'TRIAL {i+1:02d} / 12'
        assert page.is_hidden('#bfReport')
        for label in ['A', 'B', 'X']:
            assert page.is_disabled('#bfVoteA')
            if i == 0:
                page.click(f'#bfPad{label} [role="button"]')
            else:
                page.keyboard.press(label.lower())
                expect(page.locator(f'#bfPad{label} [role="button"]')).to_be_focused()
            expect(page.locator('#bfHeard'+label)).to_contain_text('Heard', timeout=5000)
            if i == 0 and label == 'A':
                page.click('#bfPause')
                assert page.is_disabled('#bfPause')
        if i == 2:
            page.mouse.move(0, 0)
            page.wait_for_timeout(250)
            page.screenshot(path=root / 'dist/Synapse-Blindfold.png')
            text = page.inner_text('#bfBooth').lower()
            for item in ['original mix','current lanes','lufs','correct','score','proposal','master','p =']:
                assert item not in text, item
        if i % 3 != 2:
            page.click('#bfPrefer'+('A' if i % 3 == 0 else 'B'))
        page.click('#bfVote'+('A' if i % 2 == 0 else 'B'))
    page.locator('#bfResults:visible').wait_for()
    page.wait_for_timeout(100)
    page.screenshot(path=root / 'dist/Synapse-Blindfold-Reveal.png')
    with page.expect_download() as result:
        page.click('#bfReport')
    text = result.value.path().read_text()
    assert all(i not in text for i, _ in sources) and '.wav' not in text
    r = json.loads(text)
    assert r['total'] == r['policy']['trials'] == len(r['rounds']) == 12
    assert 'Original mix' == r['names'][0] and 'Current lanes' in r['names'][1]
    assert all(s['gain'] <= 0 for s in r['levels'])
    difference = abs(r['levels'][0]['matched']-r['levels'][1]['matched'])
    assert difference <= .10
    assert r['neutral'] == 4 and sum(r['preferences']) == 8
    correct = sum(item[item['answer']] == item['x'] for item in r['rounds'])
    assert r['correct'] == correct
    assert r['probability'] == sum(math.comb(12, k) for k in range(correct, 13))/4096
    assert r['significant'] == (r['probability'] <= .05)
    print('Full reveal, preference, probability, privacy and level match verified. LU gap', difference)
    page.click('#bfReturn')
    assert page.input_value('#sessionCode') == sources[-1][1]
    assert page.is_disabled('#sessionApprove')
    page.select_option('#bfOne', 'pass-0')
    page.select_option('#bfTwo', 'pass-2')
    start(page)
    page.keyboard.press('b')
    page.set_viewport_size(dict(width=390, height=844))
    page.wait_for_timeout(250)
    assert page.eval_on_selector('#bfBooth', 'e => e.scrollWidth <= e.clientWidth + 1')
    page.screenshot(path=root / 'dist/Synapse-Blindfold-Mobile.png')
    page.keyboard.press('Escape')
    expect(page.locator('#bfBooth')).to_be_hidden()
    assert not page.is_visible('#bfReport')
    page.set_viewport_size(dict(width=1440, height=1080))
    print('Proposal comparison, escape, mobile and abort without disclosure verified')
    master(page)
    page.select_option('#bfOne','mix')
    start(page)
    abort(page)
    page.select_option('#bfOne','pass-0')
    start(page)
    abort(page)
    page.click('#bfPin')
    page.click('#sessionApprove')
    load(page, *sources[0])
    master(page)
    page.select_option('#bfOne','pin')
    page.select_option('#bfTwo','master')
    start(page)
    page.keyboard.press('x')
    expect(page.locator('#bfHeardX')).to_contain_text('Heard')
    abort(page)
    print('Mix vs master, proposal vs master and pinned vs new master passed')
    page.click('#sessionApprove')
    for take, original in sources:
        load(page, take, original)
    expect(page.locator('#sessionTakes option')).to_have_count(3)
    page.click('#releasePair')
    assert page.is_hidden('#bfSetup') and not page.locator('#bfOne option').count()
    assert not errors, errors
    print('Originals retained, no unexpected approvals, pins cleared on release')


exercise('Blindfold', run)
