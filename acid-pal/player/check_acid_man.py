"""Check the offline Chain display in Chrome with normal and fallback graphics."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

dist = Path(os.getenv('ACID_PAL_DIST', Path(__file__).parent / 'dist')).resolve()

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--mute-audio', '--disable-audio-output'])
    for fallback in (False, True):
        page = browser.new_page(viewport={'width': 1854, 'height': 998})
        if fallback:
            page.add_init_script("Object.defineProperty(navigator, 'gpu', {value: undefined})")
            page.add_init_script("Element.prototype.requestFullscreen = () => Promise.reject(Error('disabled'))")
        page.goto((dist / 'ACID-PAL-Chain.html').as_uri())
        screen = page.locator('.acidTube')
        expect(screen.locator('canvas')).to_be_visible(timeout=15000)
        backend = screen.get_attribute('data-renderer')
        assert backend in (['webgl2'] if fallback else ['mleko-crt', 'webgl2'])
        idle = screen.screenshot()
        jam = page.locator('.key.jamKeys button')
        if not jam.count():
            page.locator('.key.duetMix button').click()
        jam.click()
        expect(page.locator('.key.midiKeys button')).to_have_attribute('aria-pressed', 'true')
        page.keyboard.down('g')
        expect(page.locator('.midiNote')).to_have_text('YOU · G2')
        page.wait_for_timeout(250)
        assert screen.screenshot() != idle, 'Display stayed still during the jam'
        canvas = screen.locator('canvas').element_handle()
        screen.click()
        stage = page.locator('.acidStage')
        expect(stage).to_be_visible()
        if not fallback and page.evaluate('document.fullscreenEnabled'):
            page.wait_for_function("document.fullscreenElement === document.querySelector('.acidStage')")
        assert canvas.evaluate("el => el === document.querySelector('.acidStage canvas')")
        page.keyboard.press('Escape')
        expect(stage).to_have_count(0)
        expect(screen).to_be_focused()
        expect(page.locator('.output .state')).to_have_text('RECORDING')
        page.keyboard.press('Space')
        stage.click()
        expect(stage).to_have_count(0)
        assert canvas.evaluate("el => el === document.querySelector('.acidTube canvas')")
        page.emulate_media(reduced_motion='reduce')
        page.wait_for_timeout(250)
        # Reduced motion freezes the shader clock, but Astra can still answer.
        # Compare two frames of the same expression, excluding transitions.
        frames = {}
        for _ in range(8):
            face = screen.get_attribute('data-expression')
            frame = screen.screenshot()
            if face and screen.get_attribute('data-expression') == face:
                if face in frames:
                    assert frame == frames[face], f'{backend} animated a reduced-motion {face} face'
                    break
                frames[face] = frame
            page.wait_for_timeout(250)
        else:
            raise AssertionError('No stable expression for reduced-motion comparison')
        page.keyboard.up('g')
        page.keyboard.press('Escape')
        expect(page.locator('.output .state')).to_have_text('READY')
        screen.click()
        page.keyboard.press('Space')
        expect(page.locator('.output .state')).to_have_text('PLAYING')
        expect(stage).to_be_visible()
        page.keyboard.press('Space')
        expect(page.locator('.output .state')).to_have_text('READY')
        stage.click()
        print(backend, 'jam and still frame verified')
        page.close()
    browser.close()
