"""Exercise Discern with its shipped score, real Web Audio time and muted output.

These are diagnostic signals and scripted choices. The test observes the random
route in the page, without changing the draw, audio clock or listening policy.
"""
import math
import os
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import wave

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
SCORE = (ROOT / 'synapse/discern/Discern.mleko').read_text()
DB = 'mleko.synapse.discern'
AXES = ('tone', 'dynamics', 'width')


def examples():
    # A broadband stereo pulse on each beat. All three phrases have distinct
    # dry samples, transient peaks and nonzero mid and side components.
    for title, rate in [('Mix', 48000), ('Reference', 44100)]:
        period = round(rate * (.5 if title == 'Mix' else .6))
        with wave.open(str(DIST / f'Discern-{title}.wav'), 'wb') as out:
            out.setparams((2, 2, rate, 0, 'NONE', ''))
            for low, high in [(100, 4400), (280, 5300), (560, 6200)]:
                pulse = bytearray()
                for j in range(period):
                    phase = 2 * math.pi * j / rate
                    env = math.exp(-6 * j / period)
                    a = .45 * math.sin(low * phase)
                    b = .20 * math.sin(high * phase)
                    left, right = a + b, .7 * a - .5 * b
                    if title == 'Reference':
                        right = .9 * left
                    pulse.extend(struct.pack('<hh', int(32767 * env * left), int(32767 * env * right)))
                out.writeframes(pulse * 8)
    (DIST / 'Discern-Take.mleko').write_text("""session {
  rate 48000 frames 576000
  base { hz 3000 gain 0 threshold -18 ratio 1 spread 100 }
  at 24000 gain 2
  at 24000 ratio 2
  at 24000 spread 110
  at 192000 gain 1
  at 384000 gain 1.5
}
""")


def capture(page, suffix=''):
    page.mouse.move(0, 0)
    page.screenshot(path=DIST / f'Synapse-Discern{suffix}.png')


def databases(page):
    return page.evaluate('async () => (await indexedDB.databases()).map(d => d.name)')


def evidence(page):
    assert DB in databases(page)
    return page.evaluate("""name => new Promise((resolve,reject) => {
        const req = indexedDB.open(name, 1);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
            const db = req.result, rows = db.transaction('evidence').objectStore('evidence').getAll();
            rows.onsuccess = () => resolve(rows.result);
            rows.onerror = () => reject(rows.error);
            db.close();
        };
    })""", DB)


def complete(page, axis, preferred=1, duplicate=False, screenshots=False):
    selector = '#ds' + axis.title()
    page.click(selector)
    expect(page.locator(selector)).to_have_attribute('aria-pressed', 'true')
    position = page.input_value('#dsCue')
    page.click('#dsStart')
    try:
        expect(page.locator('#bfActive')).to_be_visible(timeout=15000)
    except AssertionError:
        print(page.inner_text('#dsHint'), page.inner_text('#bfHint'))
        raise
    for trial in range(1, 13):
        expect(page.locator('#bfCount')).to_have_text(f'TRIAL {trial:02} / 12')
        assert page.is_hidden('#tsConsent') and page.is_hidden('#bfResults')
        assert page.is_disabled('#bfVoteA') and page.is_disabled('#bfVoteB')
        expect(page.locator('#bfNeutral')).to_have_attribute('aria-pressed', 'true')
        draw = page.evaluate('window.testRoute')
        a, x = draw & 1, (draw >> 1) & 1
        for label in 'ABX':
            page.keyboard.press(label.lower())
            page.wait_for_function(
                "label => document.querySelector('#bfHeard' + label).textContent.includes('Heard')",
                arg=label, timeout=5000)
        if screenshots and trial == 5:
            capture(page, '-Blind')
        page.click('#bfPrefer' + ('A' if a == preferred else 'B'))
        page.click('#bfVote' + ('A' if a == x else 'B'))
    expect(page.locator('#bfTitle')).to_contain_text('12 of 12')
    expect(page.locator('#tsSave')).to_be_visible()
    expect(page.locator('#tsOutcome')).to_contain_text(
        'Preferred the adjustment' if preferred else 'Preferred the original')
    expect(page.locator('#tsNotice')).to_contain_text('Trance')
    if screenshots:
        assert DB not in databases(page)
        capture(page, '-Consent')
    page.click('#tsSave')
    expect(page.locator('#tsSaved')).to_contain_text(
        'already saved' if duplicate else 'Saved in this browser')
    page.click('#bfReturn')
    print('Duplicate refused' if duplicate else 'Saved', axis, position, page.inner_text('#tsCount'), flush=True)


def check_rows(page, expected):
    rows = evidence(page)
    assert sorted(r['axis'] for r in rows) == sorted(expected), rows
    assert len({r['id'] for r in rows}) == len(rows)
    for row in rows:
        axis = row['axis']
        assert row['amount'] == (20 if axis == 'width' else 3)
        assert row['trials'] == row['correct'] == 12
        assert row['listen'] == 500 and row['fade'] == 12
        assert row['genre'] == 'trance' and row['section'] == 'breakdown'
        assert row['left'] == (12 if axis == 'width' else 0)
        assert row['right'] == 12 - row['left']
        assert row[axis] == (-1 if axis == 'dynamics' else 1)
        assert all(row[k] == 0 for k in AXES if k != axis)
        assert not set(row).intersection({'audio', 'rounds', 'answers', 'name', 'clips'})
    return rows


def configure(page, source):
    page.click('#leavePair')
    page.click('#edit')
    page.fill('#code', source)
    page.click('#apply')
    expect(page.locator('#editor')).to_be_hidden()
    page.click('#compare')


def run(browser, url):
    errors, posts = [], []
    context = browser.new_context(viewport=dict(width=1440, height=1080))
    page = context.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda req: posts.append(req.post_data) if req.method == 'POST' else None)
    page.goto(url)
    page.locator('#mode').filter(has_text='SCORE PREVIEW').wait_for()
    page.click('#edit')
    assert page.input_value('#code').strip() == SCORE.strip()
    page.click('#apply')
    page.click('#compare')
    page.set_input_files('#mixFile', DIST / 'Discern-Mix.wav')
    page.set_input_files('#refFile', DIST / 'Discern-Reference.wav')
    page.click('#measurePair')
    expect(page.locator('#cxStrip button')).to_have_count(3, timeout=30000)
    expect(page.locator('#dsCue option')).to_have_count(3)
    cues = page.eval_on_selector_all('#dsCue option', 'opts=>opts.map(o=>o.value)')
    assert page.is_disabled('#tsEnable') and DB not in databases(page)
    assert page.eval_on_selector_all('#dsBank svg', 'nodes=>nodes.length===3 && nodes.every(e=>e.clientWidth>60)')
    page.select_option('#cxGenre', 'trance')
    page.click('#cxAll')
    for i, cue in enumerate(cues):
        page.select_option('#dsCue', cue)
        expect(page.locator('#cxPassage')).to_have_value(str(i))
        page.select_option('#cxSection', 'breakdown')
    page.select_option('#cxPassage', '0')
    expect(page.locator('#dsCue')).to_have_value(cues[0])
    print('Three labelled passages ready', cues, flush=True)

    page.evaluate("""() => {
        const random = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = array => {
            random(array);
            if (array instanceof Uint32Array && array.length === 1) window.testRoute = array[0];
            return array;
        };
    }""")
    complete(page, 'tone', screenshots=True)
    check_rows(page, ['tone'])
    complete(page, 'dynamics')
    complete(page, 'width', preferred=0)
    check_rows(page, AXES)
    assert page.is_disabled('#tsEnable')
    cards = page.locator('#tsMeters > div')
    for i in range(3):
        expect(cards.nth(i)).to_contain_text('1 / 3 passages')
    complete(page, 'tone', duplicate=True)
    check_rows(page, AXES)
    page.select_option('#cxPassage', '1')
    complete(page, 'tone')
    assert page.is_disabled('#tsEnable')
    page.select_option('#dsCue', cues[2])
    complete(page, 'tone')
    expected = [*AXES, 'tone', 'tone']
    check_rows(page, expected)
    expect(cards.nth(0)).to_contain_text('10% influence')
    for i in (1, 2):
        expect(cards.nth(i)).to_contain_text('1 / 3 passages')
        expect(cards.nth(i)).to_contain_text('0% influence')
    expect(page.locator('#tsEnable')).to_have_attribute('aria-pressed', 'false')

    # All three take controls are active. Only EQ may change under advice.
    page.set_input_files('#sessionFile', DIST / 'Discern-Take.mleko')
    expect(page.locator('#sessionStatus')).to_contain_text('Imported')
    original = page.input_value('#sessionCode')
    page.click('#tsEnable')
    expect(page.locator('#tsEnable')).to_have_attribute('aria-pressed', 'true')
    page.click('#sessionAsk')
    page.click('[data-taste="suggestion"] button')
    expect(page.locator('#sessionCode')).not_to_have_value(original)
    edited = page.input_value('#sessionCode')
    assert edited == original.replace('24000 gain 2', '24000 gain 2.1').replace(
        '192000 gain 1', '192000 gain 1.2').replace('384000 gain 1.5', '384000 gain 1.65'), edited
    assert page.is_disabled('#sessionApprove')
    page.click('#sessionUndo')
    expect(page.locator('#sessionCode')).to_have_value(original)
    print('Only EQ influenced the local Session suggestion. The original take was restored.', flush=True)
    page.click('#tsManage')
    expect(page.locator('#tsRows button')).to_have_count(5)
    page.eval_on_selector('#reference', 'e=>e.scrollTop=0')
    capture(page)
    page.set_viewport_size(dict(width=390, height=844))
    page.eval_on_selector('#dsRack', "e=>e.scrollIntoView({block:'center'})")
    assert page.eval_on_selector('#tsRack', 'e=>e.scrollWidth<=e.clientWidth+1')
    expect(page.locator('#dsStart')).to_be_in_viewport(ratio=.95)
    assert page.eval_on_selector_all('#dsBank svg', 'nodes=>nodes.every(e=>e.clientWidth>60)')
    capture(page, '-Mobile')
    page.set_viewport_size(dict(width=1440, height=1080))

    page.select_option('#cxSection', 'drop')
    expect(page.locator('#tsEnable')).to_be_disabled()
    expect(page.locator('#tsEnable')).to_have_attribute('aria-pressed', 'false')

    # A change of shelf amount withholds only EQ evidence. Reinstating the
    # original amount restores eligibility without restoring agent consent.
    fixed = SCORE.replace('genre audio', 'genre trance').replace('section audio', 'section breakdown')
    configure(page, fixed.replace('eq 3', 'eq 2'))
    expect(cards.nth(0)).to_contain_text('0 / 3 passages')
    for i in (1, 2):
        expect(cards.nth(i)).to_contain_text('1 / 3 passages')
    expect(page.locator('#tsEnable')).to_be_disabled()
    configure(page, fixed)
    expect(cards.nth(0)).to_contain_text('10% influence')
    expect(page.locator('#tsEnable')).to_have_attribute('aria-pressed', 'false')
    print('The .mleko EQ amount gates only matching EQ evidence.', flush=True)

    configure(page, SCORE.replace('consent explicit', 'consent off'))
    expect(page.locator('#tsStatus')).to_contain_text('Listening only')
    assert page.is_hidden('#tsMeters') and page.is_disabled('#tsEnable')
    check_rows(page, expected)
    page.click('#tsManage')
    page.click('#tsForget')
    page.click('#tsErase')
    expect(page.locator('#tsStatus')).to_contain_text('erased')
    assert not evidence(page)
    assert not {'mleko.synapse.taste', 'mleko.synapse.context'}.intersection(databases(page))
    assert not any(k in (body or '') for body in posts for k in
                   ('"weights"', '"preferences"', '"correct"', '"rounds"', '"genreScore"', '"genre":"trance"'))
    assert not errors, errors
    print('Relabelling, private listening, separate storage and erasure verified.', flush=True)
    context.close()


if __name__ == '__main__':
    examples()
    with tempfile.TemporaryDirectory() as tmp:
        proc = subprocess.Popen(
            ['node', 'synapse/discern/server.mjs', 'synapse/correction/rules.mjs'], cwd=ROOT,
            env=dict(os.environ, PORT='0', SYNAPSE_DISCERN_DIR=tmp),
            stderr=subprocess.PIPE, text=True)
        try:
            startup = []
            for line in proc.stderr:
                if 'http://127.0.0.1:' in line:
                    url = line.strip().split()[-1]
                    break
                startup.append(line)
            else:
                raise RuntimeError('Discern failed to start. ' + ''.join(startup))
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=shutil.which('chromium'),
                                             args=['--mute-audio', '--disable-gpu'])
                try:
                    run(browser, url)
                finally:
                    browser.close()
        finally:
            proc.terminate()
            proc.wait(timeout=5)
