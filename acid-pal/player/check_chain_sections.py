"""Use the offline Effect Knobs controls and verify the downloads independently."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

from playwright.sync_api import expect, sync_playwright
from check_chain_pack import check, cli


dist = Path(os.environ.get('ACID_PAL_DIST', Path(__file__).parent / 'dist')).resolve()
webkit = os.environ.get('ACID_TEST_WEBKIT') == '1'
engine = 'webkit' if webkit else 'chromium'
url = 'https://localhost/ACID-PAL-Chain.html'
errors = []


def local(route):
    if route.request.url == url:
        route.fulfill(path=dist/'ACID-PAL-Chain.html', content_type='text/html')
    elif route.request.url.startswith('blob:'):
        route.continue_()
    else:
        errors.append(route.request.url)
        route.abort()


def button(key):
    return page.locator('.' + key + ' button')


def tap(key):
    button(key).click()


def save(key, path):
    with page.expect_download(timeout=120000) as event:
        tap(key)
    event.value.save_as(path)
    print('Saved', path.name, path.stat().st_size, flush=True)
    return path


def load(key, path):
    with page.expect_file_chooser(timeout=30000) as picker:
        tap(key)
    picker.value.set_files(path)


def identical(actual, expected):
    assert actual.read_bytes().strip() == expected.read_bytes().strip(), (actual, expected)


with sync_playwright() as pw, tempfile.TemporaryDirectory() as work:
    tmp = Path(work)
    browser = (pw.webkit.launch(executable_path=pw.webkit.executable_path) if webkit else
               pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
                                  args=['--mute-audio', '--disable-gpu']))
    try:
        page = browser.new_page(viewport={'width': 1180, 'height': 1130}, accept_downloads=True)
        page.set_default_timeout(20000)
        page.route('**/*', local)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url)
        page.locator('.key.edit button').click(timeout=45000)
        status = page.locator('[role=status]').last
        expect(button('song')).to_be_enabled(timeout=45000)
        tap('harmonica')
        expect(page.locator('.sectionMap button')).to_have_count(8)
        expect(button('span145')).to_have_text('145 HIGH NOON')
        identical(save('score', tmp/'ap001.json'), Path(__file__).resolve().parents[1]/'compositions/ap-001/the-harmonica.json')
        tap('span145')
        expect(button('outPoint')).to_have_text('OUT 176')
        page.screenshot(path=dist/f'{engine}-harmonica.png', full_page=True)
        for width in [390, 820, 1180]:
            page.set_viewport_size({'width':width,'height':1130})
            page.wait_for_timeout(200)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert page.locator('.projectRow').evaluate('el => el.scrollWidth <= el.clientWidth')
        if os.environ.get('ACID_TEST_LONG_REVIEW'):
            load('loadReview', Path(os.environ['ACID_TEST_LONG_REVIEW']))
            expect(page.locator('.reviewNote')).to_contain_text('Mirage')
            expect(button('approve')).to_be_disabled()
            tap('reject')
            expect(button('span81')).to_have_text('81 MIRAGE')
            tap('history')
            save('saveHistory', tmp/'ap001.history.json')
            tap('history')
            print('Long-form MCP packet loaded and rejected without a score edit.')
        from check_chain_projects import check_review, check_projects
        check_projects(page, button, tap, save, load, tmp, dist, expect)
        page.reload()
        page.locator('.key.edit button').click(timeout=45000)
        expect(button("song")).to_be_enabled(timeout=45000)
        check_review(page, button, tap, save, load, tmp, dist, expect)
        tap('song')
        expect(status).to_contain_text('Save History')
        tap('song')
        expect(page.locator('.sectionMap button')).to_have_count(6)
        expect(button('paste')).to_be_disabled()
        tap('span5')
        expect(button('inPoint')).to_have_text('IN 05')
        expect(button('outPoint')).to_have_text('OUT 08')
        expect(page.locator('.bar.marked')).to_have_count(4)
        page.keyboard.press(']')
        expect(button('inPoint')).to_have_text('IN 09')
        page.keyboard.press('[')
        expect(button('inPoint')).to_have_text('IN 05')
        tap('capture')
        expect(page.locator('.phraseKeys .stripTitle')).to_contain_text('CUTOFF')
        phrase = save('savePhrase', tmp/'copied.phrase.json')
        identical(phrase, dist/'Pressure-Rise.phrase.json')
        for w in [390, 820, 1180]:
            page.set_viewport_size({'width': w, 'height': 1130})
            page.wait_for_timeout(250)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert page.locator('.sectionMap').evaluate(
                'el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight')
            page.screenshot(path=dist/f'{engine}-sections-{w}.png', full_page=True)
        tap('listen')
        expect(page.locator('.state')).to_have_text('LOOP', timeout=60000)
        expect(button('duplicate')).to_be_disabled()
        expect(button('stems')).to_be_disabled()
        tap('stop')
        expect(page.locator('.state')).to_have_text('READY')
        tap('span5')
        score = dist/'Pressure-Sections.json'
        revision = str(json.loads(score.read_text())['revision'])
        tap('earlier')
        expect(button('span1')).to_have_text('01 BUILD')
        expect(button('earlier')).to_be_disabled()
        subprocess.run([cli, 'move-section', score, tmp/'swap.json', '--first', '5',
                        '--expect', revision, '--direction', 'earlier'], check=True)
        identical(save('score', tmp/'moved.json'), tmp/'swap.json')
        tap('undo')
        expect(button('inPoint')).to_have_text('IN 05')
        tap('curve')
        expect(button('curve')).to_contain_text('EASE IN')
        page.get_by_role('slider', name='Resonance').press('End')
        tap('ramp')
        subprocess.run([cli, 'automate', score, tmp/'ease.json', '--first', '5', '--last', '8',
                        '--expect', revision, '--curve', 'ease-in', '--resonance', '1'], check=True)
        identical(save('score', tmp/'curve.json'), tmp/'ease.json')
        tap('undo')
        tap('duplicate')
        expect(button('span9')).to_have_text('09 BUILD')
        expect(button('inPoint')).to_have_text('IN 09')
        expect(button('outPoint')).to_have_text('OUT 12')
        subprocess.run([cli, 'duplicate-section', score, tmp/'repeat.json', '--first', '5',
                        '--expect', revision], check=True)
        identical(save('score', tmp/'edited.json'), tmp/'repeat.json')
        tap('undo')
        expect(button('inPoint')).to_have_text('IN 05')
        tap('redo')
        expect(button('inPoint')).to_have_text('IN 09')
        tap('mark')
        expect(button('span9')).to_have_text('09 INTRO')
        tap('unmark')
        expect(button('span9')).to_have_count(0)
        tap('bar8')
        tap('inPoint')
        tap('mark')
        expect(status).to_contain_text('overlap')
        tap('undo')
        tap('undo')
        tap('undo')
        identical(save('score', tmp/'restored.json'), score)
        tap('span13')
        tap('captureAll')
        expect(page.locator('.phraseKeys .stripTitle')).to_contain_text('ALL KNOBS')
        tap('paste')
        load('loadPhrase', score)
        expect(status).to_contain_text('unknown field')
        expect(page.locator('.phraseKeys .stripTitle')).to_contain_text('ALL KNOBS')
        load('loadPhrase', phrase)
        expect(page.locator('.phraseKeys .stripTitle')).to_contain_text('CUTOFF')
        tap('undo')
        tap('span13')
        tap('paste')
        subprocess.run([cli, 'paste', score, tmp/'native.json', '--first', '13', '--last', '16',
                        '--phrase', phrase, '--expect', revision], check=True)
        identical(save('score', tmp/'pasted.json'), tmp/'native.json')
        tap('song')
        tap('stems')
        tap('stop')
        expect(status).to_contain_text('cancelled')
        stem_file = save('stems', tmp/'DAW.zip')
        identical(stem_file, dist/'Pressure-Sections.zip')
        check(stem_file)
        live_file = save('liveZip', tmp/'Live.zip')
        check(live_file)
        tap('example')
        tap('sections')
        expect(button('mark')).to_be_disabled()
        expect(button('paste')).to_be_disabled()
        tap('captureAll')
        expect(page.locator('.phraseKeys .stripTitle')).to_have_text('ALL KNOBS / 24')
        tap('clear')
        tap('clear')
        expect(button('paste')).to_be_enabled()
        assert not errors, errors
        print(engine, 'section edits, undo, phrase import/export, take extraction, loop, cancel and DAW ZIP passed.')
    finally:
        browser.close()
