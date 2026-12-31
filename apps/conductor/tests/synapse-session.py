"""Synapse Session integration with real Chromium audio and offline rules."""
import math
import os
import re
import shutil
import struct
import subprocess
import tempfile
import time
import wave
from pathlib import Path

from playwright.sync_api import sync_playwright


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
        tracks.append(str(track))
    return tracks


def open_pair(browser, url, files, errors):
    page = browser.new_page(viewport={'width': 1600, 'height': 1200})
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


def record(page):
    page.click('#sessionRecord')
    page.locator('#sessionStatus').filter(has_text='Recording').wait_for()
    return time.monotonic()


def drag_gain(page, offsets, steps):
    face = page.locator('#sessionDials [data-dial=gain] .studioFace')
    face.scroll_into_view_if_needed()
    box = face.bounding_box()
    x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
    page.mouse.move(x, y)
    page.mouse.down()
    for offset in offsets:
        page.mouse.move(x, y + offset, steps=steps)
    page.mouse.up()


def run(browser, url, files):
    errors = []
    page = open_pair(browser, url, files, errors)
    started = record(page)
    drag_gain(page, [-41, 32, -24], 9)
    # Leave one gap over the first actual mix boundary (4 seconds).
    page.wait_for_timeout(max(0, 4450 - int(1000 * (time.monotonic() - started))))
    drag_gain(page, [29, -19], 6)
    page.click('#sessionStop')
    page.locator('#sessionStatus').filter(has_text='Saved').wait_for()
    code = page.input_value('#sessionCode')
    frames = [int(x) for x in re.findall(r'\bat (\d+) gain ', code)]
    rate = int(re.search(r'\brate (\d+)', code)[1])
    assert len(frames) > 12 and frames == sorted(frames), frames
    assert frames[0] < 4 * rate < frames[-1], frames
    print('Recorded', len(frames), 'gain events across mix phrases')
    page.click('#sessionAsk')
    ideas = page.locator('#sessionIdeas button')
    ideas.first.wait_for()
    assert page.input_value('#sessionCode') == code
    page.mouse.move(0, 0)
    page.eval_on_selector('#reference', 'el => el.scrollTop = 0')
    ideas.first.scroll_into_view_if_needed()
    page.wait_for_timeout(250)
    page.screenshot(path=root / 'dist/Synapse-Session.png')
    ideas.first.click()
    assert page.input_value('#sessionCode') != code
    page.click('#sessionUndo')
    assert page.input_value('#sessionCode') == code
    page.click('#sessionAsk')
    ideas.last.click()
    page.click('#sessionRestore')
    assert page.input_value('#sessionCode') == code
    with page.expect_download() as download:
        page.click('#sessionDownload')
    assert download.value.suggested_filename.endswith('.mleko')
    assert download.value.path().read_text().strip() == code.strip()
    print('Verified agent proposals, undo, original restore and exact score download')
    assert page.is_disabled('#sessionApprove')
    page.click('#sessionEdit summary')
    page.fill('#sessionCode', code.replace('gain 0 ', 'gain 99 ', 1))
    page.click('#sessionApply')
    assert page.is_disabled('#sessionPlay') and page.is_disabled('#sessionApprove')
    page.click('#sessionReset')
    page.fill('#sessionCode', code.replace('gain 0 ', 'gain -1.25 ', 1))
    page.click('#sessionApply')
    assert 'gain -1.25 ' in page.input_value('#sessionCode')
    page.set_input_files('#sessionFile',dict(name='Performance.mleko',mimeType='text/plain',buffer=code.encode()))
    page.locator('#sessionStatus').filter(has_text='Imported').wait_for()
    assert page.input_value('#sessionCode')==code
    page.click('#sessionEdit summary')
    print('Verified physical limits, typed editing and reimport')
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
    print('Verified performance review, approval and full-length 24-bit stereo export')

    # Close the entire browser context as soon as a checkpoint is acknowledged.
    record(page)
    drag_gain(page, [33, -11], 4)
    page.locator('#sessionDurable').filter(has_text=re.compile(r'\b[1-9]\d* saved')).wait_for()
    page.close()
    page = open_pair(browser, url, files, errors)
    page.wait_for_function('''() => [...document.querySelectorAll('#sessionTakes option')]
        .some(option => option.textContent.includes('Interrupted'))''')
    choice = page.locator('#sessionTakes option').filter(has_text='Interrupted').first
    page.select_option('#sessionTakes', value=choice.get_attribute('value'))
    page.click('#sessionLoad')
    page.wait_for_function("() => document.querySelector('#sessionCode').value.includes('at ')")
    restored = page.input_value('#sessionCode')
    assert restored != code and re.search(r'\bat \d+ gain ', restored), restored
    page.wait_for_function("() => !document.querySelector('#sessionResume').disabled")
    page.click('#sessionResume')
    page.locator('#sessionStatus').filter(has_text='Recording').wait_for()
    drag_gain(page, [-17, 18], 4)
    page.click('#sessionStop')
    page.locator('#sessionStatus').filter(has_text='Saved').wait_for()
    resumed = page.input_value('#sessionCode')
    assert resumed.startswith(restored.rsplit('}', 1)[0]) and len(resumed) > len(restored)
    assert page.locator('#sessionTakes option').count() == 3
    print('Punch-in preserved recovered events and created a separate take')
    page.set_viewport_size(dict(width=390,height=844))
    page.wait_for_timeout(300)
    assert page.evaluate("document.querySelector('#reference').scrollWidth<=document.querySelector('#reference').clientWidth+1")
    assert not errors, errors
    print('Recovered interrupted take from durable checkpoint in a fresh browser context')
    page.set_viewport_size(dict(width=1600,height=1200))
    page.click('#phraseAdvisor button:has-text("New stage")')
    page.click('#recordTake')
    page.locator('#takeStatus').filter(has_text='REC ·').wait_for()
    page.click('#recordTake')
    assert not errors, errors
    print('Touch phrase recorder is available within Session')


with tempfile.TemporaryDirectory() as tmp:
    files = test_signals(Path(tmp))
    proc = subprocess.Popen(
        ['node', 'synapse/session/server.mjs', 'synapse/correction/rules.mjs'],
        cwd=root, env=dict(os.environ, PORT='0', SYNAPSE_SESSION_DIR=tmp),
        stderr=subprocess.PIPE, text=True)
    try:
        private = next((line.strip().split()[-1] for line in proc.stderr if 'http://127.0.0.1:' in line), None)
        assert private, 'Session server failed to launch'
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=['--mute-audio', '--disable-gpu'])
            try:
                run(browser, private, files)
            finally:
                browser.close()
    finally:
        proc.terminate()
        proc.wait(timeout=5)
