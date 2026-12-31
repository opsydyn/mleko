"""Automated Context integration. The synthetic listener observes its own random
draws in Playwright only. There is no test mode in the shipped desk."""
import json
from playwright.sync_api import expect
from synapse_session_browser import root, performance, open_pair, save_source, exercise, load


def configure(page, source):
    page.click('#leavePair')
    page.click('#edit')
    page.fill('#code', source)
    page.click('#apply')
    expect(page.locator('#editor')).to_be_hidden()
    page.click('#compare')


def complete(page, mode='save', reverse=False):
    page.click('#bfStart')
    expect(page.locator('#bfActive')).to_be_visible(timeout=15000)
    for i in range(6):
        assert page.is_hidden('#tsConsent') and page.is_hidden('#bfResults')
        expect(page.locator('#bfCount')).to_have_text(f'TRIAL 0{i+1} / 06')
        draw = page.evaluate('window.testRoute')
        a, x = draw & 1, (draw >> 1) & 1
        for label in 'ABX':
            page.keyboard.press(label.lower())
            expect(page.locator('#bfHeard'+label)).to_contain_text('Heard')
        if mode != 'neutral':
            page.click('#bfPrefer'+('A' if a == (0 if reverse else 1) else 'B'))
        page.click('#bfVote'+('A' if a == x else 'B'))
    expect(page.locator('#bfTitle')).to_contain_text('6 of 6')
    if mode == 'unresolved':
        expect(page.locator('#tsOutcome')).to_contain_text('No single reliable')
        assert page.is_hidden('#tsSave')
    else:
        expect(page.locator('#tsOutcome')).to_contain_text('Wider' if reverse else 'Narrower')
        expect(page.locator('#tsNotice')).to_contain_text('Techno' if reverse else 'Trance')
        if mode == 'save' and not reverse:
            page.screenshot(path=root / 'dist/Synapse-Context-Consent.png')
        page.click('#tsSave')
        expect(page.locator('#tsSaved')).to_contain_text(
            'already saved' if mode == 'duplicate' else 'Saved in this browser')
    page.click('#bfReturn')
    print('Completed', mode, page.inner_text('#tsCount'))


def run(browser, url, files):
    errors = []
    context = browser.new_context(viewport=dict(width=1440, height=1080))
    page = open_pair(browser, url, files, errors, context=context)
    page.on('pageerror', lambda e: print('Page error', str(e)))
    posts = []
    page.on('request', lambda req: posts.append(req.post_data) if req.method == 'POST' else None)
    page.set_viewport_size(dict(width=1440, height=1080))
    page.evaluate("""() => {
        const random = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = array => {
            random(array);
            if (array instanceof Uint32Array && array.length === 1) window.testRoute = array[0];
            return array;
        }
    }""")
    text = (root / 'synapse/context/Context.mleko').read_text()
    source = text.replace('trials 12', 'trials 6').replace('listen 500 ms', 'listen 250 ms').replace('runs 8', 'runs 10')
    source = source.replace('minimum 3 tests', 'minimum 2 tests')
    configure(page, source)
    expect(page.locator('#cxStrip button')).to_have_count(3)
    print('Audio evidence', page.inner_text('#cxStrip'))
    expect(page.locator('#cxState')).to_contain_text('Choose genre')
    assert 'Auto' in page.inner_text('#cxGenre')
    page.screenshot(path=root / 'dist/Synapse-Context-Detection.png')
    expect(page.locator('#tsEnable')).to_be_disabled()
    width = """session {
  rate 48000 frames 576000
  base { hz 1000 gain 0 threshold -18 ratio 1 spread 82 }
  at 24000 spread 84
  at 192000 spread 80
  at 384000 spread 82
}"""
    sources = [save_source(page, n, value)
               for n, value in enumerate([performance(1), performance(2), width], 1)]
    for (_, content), tag in zip(sources, 'ABC'):
        (root / 'dist' / f'Context-{tag}.mleko').write_text(content+'\n')
    page.click('#compSuggest')
    page.click('#jdRun')
    expect(page.locator('#jdRows button')).to_have_count(5, timeout=90000)
    baseline = page.inner_text('#jdRows')
    page.click('#sessionPlay')
    page.locator('#sessionStop:enabled').wait_for()
    page.wait_for_timeout(850)
    page.click('#sessionStop')
    page.click('#sessionApprove')
    page.click('#bounce')
    page.locator('#masterStatus').filter(has_text='trim').wait_for(timeout=60000)
    page.locator('#bfPin:visible').wait_for()
    page.select_option('#bfTwo', 'master')
    cues = page.eval_on_selector_all('#bfCue option', 'opts=>opts.map(o=>o.value)')
    print('Five real proposals and live master ready', cues)
    assert len(cues) == 3
    page.select_option('#bfCue', cues[0])
    complete(page, 'unresolved')
    assert 'mleko.synapse.context' not in page.evaluate('async()=> (await indexedDB.databases()).map(d=>d.name)')
    page.select_option('#cxGenre', 'trance')
    page.click('#cxAll')
    page.select_option('#cxSection', 'breakdown')
    complete(page)
    expect(page.locator('#tsCount')).to_contain_text('1 matching / 1 saved')
    assert page.is_disabled('#tsEnable')
    page.select_option('#cxPassage', '1')
    assert page.input_value('#bfCue') == cues[1]
    page.select_option('#cxGenre', 'techno')
    page.select_option('#cxSection', 'drop')
    complete(page, reverse=True)
    expect(page.locator('#tsCount')).to_contain_text('1 matching / 2 saved')
    assert page.is_disabled('#tsEnable')
    page.select_option('#bfCue', cues[2])
    expect(page.locator('#cxPassage')).to_have_value('2')
    page.select_option('#cxSection', 'breakdown')
    complete(page)
    expect(page.locator('#tsCount')).to_contain_text('2 matching / 3 saved')
    expect(page.locator('#tsEnable')).to_be_enabled()
    expect(page.locator('#tsMeters')).to_contain_text('Narrower')
    assert page.is_hidden('#tsAdvice')
    page.click('#sessionApprove')  # revoke master
    page.click('#tsEnable')
    expect(page.locator('#tsAdvice')).to_be_visible()
    print('Scoped advisory', page.inner_text('#tsPick'))
    assert page.inner_text('#jdRows') == baseline
    page.click('#tsInspect')
    expect(page.locator('#jdCue')).to_have_value('2')
    page.click('#sessionAsk')
    idea = page.locator('[data-taste="suggestion"] button')
    expect(idea).to_be_visible()
    original = page.input_value('#sessionCode')
    idea.click()
    expect(page.locator('#sessionCode')).not_to_have_value(original)
    assert 'at 192000 spread 80\n' in page.input_value('#sessionCode')
    assert page.is_disabled('#sessionApprove')
    page.click('#sessionUndo')
    expect(page.locator('#sessionCode')).to_have_value(original)
    page.click('#tsManage')
    expect(page.locator('#tsRows button')).to_have_count(3)
    expect(page.locator('#tsRows [data-context=active]')).to_have_count(2)
    page.eval_on_selector('#reference', 'e=>e.scrollTop=0')
    page.mouse.move(0, 0)
    page.screenshot(path=root / 'dist/Synapse-Context.png')
    page.set_viewport_size(dict(width=390, height=844))
    page.eval_on_selector('#reference', 'e=>e.scrollTop=0')
    assert page.eval_on_selector('#tsRack', 'e=>e.scrollWidth<=e.clientWidth+1')
    expect(page.locator('#cxStrip [aria-pressed=true]')).to_be_in_viewport(ratio=.95)
    page.screenshot(path=root / 'dist/Synapse-Context-Mobile.png')
    page.set_viewport_size(dict(width=1440, height=1080))
    page.click('#sessionAsk')
    expect(idea).to_be_visible()
    page.select_option('#cxSection','drop')
    expect(page.locator('#tsCount')).to_contain_text('0 matching / 3 saved')
    assert page.is_hidden('#tsAdvice') and page.is_disabled('#tsEnable')
    expect(idea).to_have_count(0)
    page.select_option('#cxGenre','techno')
    expect(page.locator('#tsCount')).to_contain_text('1 matching / 3 saved')
    assert page.is_disabled('#tsEnable')
    page.select_option('#cxSection','breakdown')
    expect(page.locator('#tsCount')).to_contain_text('0 matching / 3 saved')
    print('Opposite preferences isolated by both axes, unchanged reference scores, scoped edit and undo verified')
    page.click('#cxReset')
    expect(page.locator('#cxGenre')).to_have_value('')
    configure(page, source.replace('genre audio','genre trance').replace('section audio','section breakdown'))
    expect(page.locator('#tsCount')).to_contain_text('2 matching / 3 saved')
    assert page.is_disabled('#cxGenre') and page.is_disabled('#cxSection')
    assert page.get_attribute('#tsEnable','aria-pressed') == 'false'
    configure(page, source.replace('genre audio','genre manual').replace('section audio','section manual'))
    expect(page.locator('#cxState')).to_contain_text('Choose genre and section')
    expect(page.locator('#tsEnable')).to_be_disabled()
    configure(page, source.replace('consent explicit','consent off'))
    expect(page.locator('#tsStatus')).to_contain_text('Listening only')
    assert page.is_hidden('#cxPanel') and page.is_hidden('#tsMeters')
    configure(page, source)
    for take, saved in sources:
        load(page, take, saved)
    assert all(not any(k in (body or '') for k in ['"weights"', '"preferences"', '"correct"', '"rounds"',
        '"genreScore"','"sectionScore"','"genre":"techno"']) for body in posts)
    print('Score modes, consent and original takes verified')
    page.select_option('#cxGenre','trance')
    page.select_option('#cxSection','breakdown')
    page.click('#tsEnable')
    expect(page.locator('#tsEnable')).to_have_attribute('aria-pressed','true')
    second = context.new_page()
    second.goto(url)
    second.click('#compare')
    expect(second.locator('#tsCount')).to_contain_text('0 matching / 3 saved')
    assert second.is_disabled('#tsEnable')
    second.click('#tsManage')
    second.locator('#tsRows button').first.click()
    expect(page.locator('#tsCount')).to_contain_text('1 matching / 2 saved')
    assert page.is_disabled('#tsEnable') and page.is_hidden('#tsAdvice')
    second.click('#tsForget')
    second.click('#tsErase')
    expect(page.locator('#tsCount')).to_contain_text('0 saved')
    assert 'mleko.synapse.taste' not in page.evaluate('async()=> (await indexedDB.databases()).map(d=>d.name)')
    context.close()
    assert not errors, errors
    print('Separate database, cross-tab withdrawal and erasure verified')


exercise('Context', run)
