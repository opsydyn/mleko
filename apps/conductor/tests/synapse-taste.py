"""Automated Taste integration. The synthetic listener observes its own random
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
    if mode == 'neutral':
        expect(page.locator('#tsOutcome')).to_contain_text('No consistent preference')
        assert page.is_hidden('#tsSave')
    else:
        expect(page.locator('#tsOutcome')).to_contain_text('Narrower')
        if mode == 'skip':
            page.click('#tsSkip')
            expect(page.locator('#tsSaved')).to_contain_text('Skipped')
        else:
            if mode == 'save':
                page.screenshot(path=root / 'dist/Synapse-Taste-Consent.png')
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
    text = (root / 'synapse/taste/Taste.mleko').read_text()
    source = text.replace('trials 12', 'trials 6').replace('listen 500 ms', 'listen 250 ms').replace('runs 8', 'runs 10')
    configure(page, source)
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
        (root / 'dist' / f'Taste-{tag}.mleko').write_text(content+'\n')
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
    assert len(cues) >= 3
    page.select_option('#bfCue', cues[0])
    complete(page, 'neutral')
    complete(page, 'skip')
    assert 'mleko.synapse.taste' not in page.evaluate('async()=> (await indexedDB.databases()).map(d=>d.name)')
    for i in range(3):
        reverse = i == 1
        page.select_option('#bfOne', 'master' if reverse else 'mix')
        page.select_option('#bfTwo', 'mix' if reverse else 'master')
        page.select_option('#bfCue', cues[i])
        complete(page, reverse=reverse)
        expect(page.locator('#tsCount')).to_contain_text(f'{i+1} saved')
        if i < 2:
            assert page.is_disabled('#tsEnable')
        if not i:
            complete(page, 'duplicate')
    assert page.is_hidden('#tsAdvice')
    assert page.get_attribute('#tsEnable', 'aria-pressed') == 'false'
    page.click('#sessionApprove')  # revoke prior stage
    expect(page.locator('#sessionApprove')).to_have_text('Approve for master')
    page.click('#sessionAsk')
    assert not page.locator('[data-taste="suggestion"]').count()
    page.click('#tsEnable')
    expect(page.locator('#tsAdvice')).to_be_visible()
    print('Bounded agent recommendation', page.inner_text('#tsPick'))
    assert page.inner_text('#jdRows') == baseline
    assert page.is_enabled('#sessionApprove')  # already reviewed this original
    page.click('#tsInspect')
    expect(page.locator('#jdAgent')).to_contain_text(page.inner_text('#tsPick').split(' · ')[0])
    page.click('#sessionAsk')
    idea = page.locator('[data-taste="suggestion"] button')
    expect(idea).to_be_visible()
    original = page.input_value('#sessionCode')
    page.click('#tsEnable')
    expect(idea).to_have_count(0)
    assert page.is_hidden('#tsAdvice')
    page.click('#tsEnable')
    expect(page.locator('#tsAdvice')).to_be_visible()
    page.click('#sessionAsk')
    idea.click()
    expect(page.locator('#sessionCode')).not_to_have_value(original)
    assert page.is_disabled('#sessionApprove')
    page.click('#sessionUndo')
    expect(page.locator('#sessionCode')).to_have_value(original)
    print('Agent consent, withdrawal, edit, approval isolation and undo passed')
    page.click('#tsManage')
    expect(page.locator('#tsRows button')).to_have_count(3)
    page.eval_on_selector('#reference', 'e=>e.scrollTop=0')
    page.mouse.move(0, 0)
    page.screenshot(path=root / 'dist/Synapse-Taste.png')
    page.set_viewport_size(dict(width=390, height=844))
    page.eval_on_selector('#reference', 'e=>e.scrollTop=0')
    assert page.eval_on_selector('#tsRack', 'e=>e.scrollWidth<=e.clientWidth+1')
    page.screenshot(path=root / 'dist/Synapse-Taste-Mobile.png')
    page.set_viewport_size(dict(width=1440, height=1080))
    configure(page, source.replace('confidence 95', 'confidence 99'))
    page.click('#tsManage')
    expect(page.locator('#tsRows')).to_contain_text('Held by confidence rule')
    expect(page.locator('#tsEnable')).to_be_disabled()
    assert page.is_hidden('#tsAdvice')
    configure(page, source.replace('consent explicit','consent off'))
    expect(page.locator('#tsStatus')).to_contain_text('Listening only')
    expect(page.locator('#tsEnable')).to_be_disabled()
    assert page.is_hidden('#tsMeters')
    configure(page, source.replace('influence 10','influence 0'))
    expect(page.locator('#tsEnable')).to_be_disabled()
    expect(page.locator('#tsStatus')).to_contain_text('disabled by the score')
    configure(page, source)
    expect(page.locator('#tsEnable')).to_be_enabled()
    assert page.get_attribute('#tsEnable', 'aria-pressed') == 'false'
    for take, saved in sources:
        load(page, take, saved)
    commands = [json.loads(p) for p in posts if p and '"action":"blindfold"' in p]
    assert len(commands) == 6 and all(set(c) == {'action','score','trials','confirm','revision'} for c in commands)
    assert all(not any(k in (body or '') for k in ['"weights"', '"preferences"', '"correct"', '"rounds"']) for body in posts)
    print('Stricter score, unchanged archive and local-only evidence verified')
    page.click('#tsEnable')
    expect(page.locator('#tsEnable')).to_have_attribute('aria-pressed','true')
    second = context.new_page()
    second.goto(url)
    second.click('#compare')
    expect(second.locator('#tsCount')).to_contain_text('3 saved')
    assert second.get_attribute('#tsEnable','aria-pressed') == 'false'
    second.click('#tsManage')
    second.locator('#tsRows button').first.click()
    expect(page.locator('#tsCount')).to_contain_text('2 saved')
    assert page.is_disabled('#tsEnable') and page.is_hidden('#tsAdvice')
    second.click('#tsForget')
    second.click('#tsKeep')
    expect(second.locator('#tsRows button')).to_have_count(2)
    second.click('#tsForget')
    second.click('#tsErase')
    expect(page.locator('#tsCount')).to_contain_text('0 saved')
    context.close()
    assert not errors, errors
    print('Cross-tab persistence, fresh consent, single deletion and erase verified')


exercise('Taste', run)
