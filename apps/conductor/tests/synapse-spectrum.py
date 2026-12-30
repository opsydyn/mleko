"""Muted integration check using non-musical, repeated diagnostic pulses."""
import os
import math
import struct
import subprocess
import tempfile
import wave
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
score = (root/'synapse/spectrum/Spectrum.mleko').read_text()


def pulses(path, levels):
    rate = 24000
    with wave.open(str(path), 'wb') as out:
        out.setparams((2, 2, rate, 0, 'NONE', ''))
        for level in levels:
            beat = bytearray()
            for j in range(rate//2):
                t = j/rate
                a, b, c = [.40*math.sin(2*math.pi*85*t), .24*math.sin(2*math.pi*700*t),
                           .14*math.sin(2*math.pi*4400*t)]
                g = 30000*math.exp(-12*t)*10**(level/20)
                beat.extend(struct.pack('<hh', int(g*(a+b+c)), int(g*(a+b*.5-c*.35))))
            out.writeframes(beat*8)


def run(page, url, folder):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(12000)
    page.goto(url)
    page.locator('#mode').filter(has_text='SCORE PREVIEW').wait_for()
    page.click('#compare')
    mix = folder/'metal.wav'
    ref = folder/'jazz.wav'
    pulses(mix, [-16, -6, 0, -12, 0, -16])
    pulses(ref, [-8, -12])
    page.set_input_files('#mixFile', mix)
    page.click('#measurePair')
    page.wait_for_function("()=>!document.querySelector('#cxPanel').hidden || /error|check|invalid/i.test(document.querySelector('#pairStatus').textContent)")
    print(page.inner_text('#pairStatus'), errors, flush=True)
    expect(page.locator('#spPanel')).to_be_visible()
    labels = page.inner_text('#cxStrip')
    print(labels, page.inner_text('#spPanel'), flush=True)
    assert 'House' in labels and 'Drop' in labels
    assert page.is_hidden('#pairResults')
    page.click('#spPlay')
    expect(page.locator('#spPlay')).to_have_text('Stop passage')
    page.click('#spPlay')
    page.screenshot(path=root/'dist/Synapse-Spectrum.png')
    page.set_viewport_size({'width': 390, 'height': 844})
    assert page.eval_on_selector('#tsRack','e=>e.scrollWidth<=e.clientWidth+1')
    page.locator('#spPanel').scroll_into_view_if_needed()
    page.screenshot(path=root/'dist/Synapse-Spectrum-Mobile.png')
    page.set_viewport_size({'width': 1440, 'height': 1040})
    page.set_input_files('#refFile', ref)
    page.click('#measurePair')
    expect(page.locator('#pairResults')).to_be_visible()
    expect(page.locator('#cxStrip')).to_have_text(labels, use_inner_text=True)
    page.select_option('#cxGenre','ambient')
    expect(page.locator('#cxTitle')).to_contain_text('Ambient')
    page.click('#cxReset')

    def apply(source):
        page.click('#leavePair')
        page.click('#edit')
        page.fill('#code', source)
        page.click('#apply')
        page.click('#compare')

    apply(score.replace('metal house ambient', 'metal ambient'))
    expect(page.locator('#spGenre')).to_contain_text('Outside score')
    expect(page.locator('#cxTitle')).to_contain_text('Unlabelled')
    apply(score.replace('consent explicit','consent off'))
    assert page.is_hidden('#cxPanel') and page.is_disabled('#tsEnable')
    page.click('#spRelease')
    assert not errors, errors
    print('Solo mix, audition, short reference, manual override, exclusion and private mode passed.')


with tempfile.TemporaryDirectory() as tmp:
    proc = subprocess.Popen(['node','synapse/spectrum/server.mjs','synapse/correction/rules.mjs'],
                            cwd=root, env=dict(os.environ,PORT='0',SYNAPSE_SPECTRUM_DIR=tmp),
                            stderr=subprocess.PIPE,text=True)
    try:
        url = next(line.strip().split()[-1] for line in proc.stderr if 'http://127.0.0.1:' in line)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--mute-audio'])
            run(browser.new_page(viewport={'width':1440,'height':1040}), url, Path(tmp))
            browser.close()
    finally:
        proc.terminate()
        proc.wait(timeout=5)
