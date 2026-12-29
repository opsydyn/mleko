"""Synapse Comp integration with real Chromium audio and offline rules."""
import math
import os
import shutil
import struct
import subprocess
import tempfile
import wave
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[1]


def test_signals(directory):
    # Three eight-beat phrases. The reference swaps the last two.
    tracks = []
    for i, rate in enumerate((48000, 44100)):
        track = directory / ('private-mix.wav' if i == 0 else 'secret-ref.wav')
        with wave.open(str(track), 'wb') as out:
            out.setparams((2, 2, rate, 0, 'NONE', ''))
            period = round(rate * (.6 if i else .5))
            for section, hz in enumerate((60, 4500, 800) if i else (60, 800, 4500)):
                amp = .37 if i and section == 2 else .75
                beat = bytearray()
                for j in range(period):
                    x = int(amp * 32767 * math.exp(-6 * j / period) * math.sin(2 * math.pi * hz * j / rate))
                    beat.extend(struct.pack('<hh', x, x if i else x // 4))
                out.writeframes(beat * 8)
        shutil.copyfile(track, root / 'dist' / ('Comp-Reference.wav' if i else 'Comp-Mix.wav'))
        tracks.append(str(track))
    return tracks


def open_pair(browser, url, files, errors):
    page = browser.new_page(viewport={'width': 1600, 'height': 1280})
    page.set_default_timeout(30000)
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.goto(url)
    page.locator('#mode').filter(has_text='SCORE PREVIEW').wait_for()
    page.click('#edit')
    assert 'access local' in page.input_value('#code')
    page.click('#apply')
    page.click('#compare')
    page.set_input_files('#mixFile', files[0])
    page.set_input_files('#refFile', files[1])
    page.click('#measurePair')
    page.locator('#phraseMap').filter(has_text='3 phrase pairs').wait_for()
    assert not page.is_checked('#attachPair')
    return page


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


def save_source(page, number):
    page.locator('#sessionImport:enabled').wait_for()
    page.set_input_files('#sessionFile', dict(
        name=f'Pass-{number}.mleko', mimeType='text/plain',
        buffer=performance(number == 1).encode()))
    expect(page.locator('#sessionStatus')).to_contain_text('Imported')
    original = page.input_value('#sessionCode')
    page.click('#sessionSave')
    expect(page.locator('#sessionStatus')).to_contain_text('Saved')
    expect(page.locator('#sessionTakes option')).to_have_count(number)
    return page.input_value('#sessionTakes'), original


def load(page, take_id, original):
    page.select_option('#sessionTakes', value=take_id)
    page.click('#sessionLoad')
    expect(page.locator('#sessionCode')).to_have_value(original)
    page.locator('#sessionLoad:enabled').wait_for()


def run(browser, url, files):
    errors = []
    page = open_pair(browser, url, files, errors)
    left, first = save_source(page, 1)
    right, second = save_source(page, 2)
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
    assert page.is_disabled('#sessionApprove')
    with page.expect_download() as download:
        page.click('#sessionDownload')
    assert download.value.suggested_filename.endswith('.mleko')
    assert download.value.path().read_text().strip() == master.strip()
    print('New master contains source gestures from A, B and A and downloads exactly')

    # Prove that the master remains editable, with no hidden approval carried over.
    page.click('#sessionEdit summary')
    edited = master.replace('at 96000 gain 1.75', 'at 96000 gain 1.25', 1)
    page.fill('#sessionCode', edited)
    page.click('#sessionApply')
    assert 'at 96000 gain 1.25' in page.input_value('#sessionCode')
    assert page.is_disabled('#sessionApprove')
    page.click('#sessionUndo')
    expect(page.locator('#sessionCode')).to_have_value(master)
    page.click('#sessionEdit summary')
    page.click('#sessionPlay')
    page.locator('#sessionStop:enabled').wait_for()
    page.wait_for_timeout(800)
    page.click('#sessionStop')
    page.click('#sessionApprove')
    page.click('#bounce')
    page.locator('#masterStatus').filter(has_text='trim').wait_for()
    with page.expect_download() as wav:
        page.click('#exportMaster')
    with wave.open(str(wav.value.path()), 'rb') as audio:
        assert audio.getparams()[:4] == (2, 3, 48000, 576000)
    print('Reviewed, approved and rendered the full 24-bit stereo comp')
    page.click('#sessionApprove')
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


with tempfile.TemporaryDirectory() as tmp:
    files = test_signals(Path(tmp))
    proc = subprocess.Popen(
        ['node', 'synapse/comp/server.mjs', 'synapse/correction/rules.mjs'],
        cwd=root, env=dict(os.environ, PORT='0', SYNAPSE_COMP_DIR=tmp),
        stderr=subprocess.PIPE, text=True)
    try:
        private = next((line.strip().split()[-1] for line in proc.stderr if 'http://127.0.0.1:' in line), None)
        assert private, 'Comp server failed to launch'
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=['--mute-audio', '--disable-gpu'])
            try:
                run(browser, private, files)
            finally:
                browser.close()
    finally:
        proc.terminate()
        proc.wait(timeout=5)
