"""Shared Synapse Session integration with real Chromium audio and offline rules."""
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


def test_signals(directory, product):
    # Three eight-beat phrases. The reference swaps the last two.
    tracks = []
    for i, rate in enumerate((48000, 44100)):
        track = directory / (product + ('-Reference.wav' if i else '-Mix.wav'))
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
        shutil.copyfile(track, root / 'dist' / track.name)
        tracks.append(str(track))
    return tracks


def open_pair(browser, url, files, errors, *, context=None):
    page = context.new_page() if context else browser.new_page(viewport={'width': 1600, 'height': 1280})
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


def save_source(page, number, score):
    page.locator('#sessionImport:enabled').wait_for()
    page.set_input_files('#sessionFile', dict(
        name=f'Pass-{number}.mleko', mimeType='text/plain',
        buffer=score.encode()))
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


def review(page, master, event, change):
    assert page.is_disabled('#sessionApprove')
    with page.expect_download() as download:
        page.click('#sessionDownload')
    assert download.value.suggested_filename.endswith('.mleko')
    assert download.value.path().read_text().strip() == master.strip()
    print('New master downloads exactly')

    # Prove that the master remains editable, with no hidden approval carried over.
    page.click('#sessionEdit summary')
    edited = master.replace(event, change, 1)
    page.fill('#sessionCode', edited)
    page.click('#sessionApply')
    assert change in page.input_value('#sessionCode')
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


def exercise(product, run):
    with tempfile.TemporaryDirectory() as tmp:
        files = test_signals(Path(tmp), product)
        proc = subprocess.Popen(
            ['node', f'synapse/{product.lower()}/server.mjs', 'synapse/correction/rules.mjs'],
            cwd=root, env=dict(os.environ, PORT='0', **{f'SYNAPSE_{product.upper()}_DIR': tmp}),
            stderr=subprocess.PIPE, text=True)
        try:
            private = next((line.strip().split()[-1] for line in proc.stderr if 'http://127.0.0.1:' in line), None)
            assert private, f'{product} server failed to launch'
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=['--mute-audio', '--disable-gpu'])
                try:
                    run(browser, private, files)
                finally:
                    browser.close()
        finally:
            proc.terminate()
            proc.wait(timeout=5)
