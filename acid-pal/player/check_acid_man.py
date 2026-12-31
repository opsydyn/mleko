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
        # Allow for the outline and its offset even before keyboard focus.
        for width, height in [(390, 850), (820, 850), (1280, 860), (1680, 960), (1854, 998)]:
            page.set_viewport_size({'width': width, 'height': height})
            clearance = screen.evaluate("""tube => {
                const t = tube.getBoundingClientRect()
                const box = selector => document.querySelector(selector).getBoundingClientRect()
                const clock = box('.head .screen'), output = box('.head .output'), logo = box('.identity .brand')
                return Math.min(t.top - box('#plate').top, box('.topline').top - t.bottom,
                    logo.width ? t.left - logo.right : t.top - box('.bolt0').bottom, clock.left - t.right,
                    output.left < t.right ? output.top - t.bottom : output.left - t.right) - 7
            }""")
            assert clearance >= 12, f'{width}px viewport leaves {clearance}px around the focus ring'
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            if width >= 1680:
                assert page.evaluate('document.documentElement.scrollHeight <= innerHeight')

        # Hide only the glass overlay. Chrome dithers its CSS gradient differently
        # when compositing otherwise identical WebGL frames.
        page.add_style_tag(content='.acidTube::after { display: none; }')

        # The keyboard focus ring touches the corners of the rounded bezel.
        # Compare the tube interior so focus return cannot affect pixel checks.
        def picture():
            box = screen.bounding_box()
            return page.screenshot(clip={
                'x': box['x'] + 16, 'y': box['y'] + 16,
                'width': box['width'] - 32, 'height': box['height'] - 32,
            })

        expect(screen).to_have_attribute('data-expression', 'ready')
        idle = picture()
        jam = page.locator('.key.jamKeys button')
        if not jam.count():
            page.locator('.key.duetMix button').click()
        jam.click()
        expect(page.locator('.key.midiKeys button')).to_have_attribute('aria-pressed', 'true')
        page.keyboard.down('g')
        expect(page.locator('.midiNote')).to_have_text('YOU · G2')
        page.wait_for_timeout(250)
        assert picture() != idle, 'Display stayed still during the jam'
        canvas = screen.locator('canvas').element_handle()
        screen.click()
        stage = page.locator('.acidStage')
        expect(stage).to_be_visible()
        page.wait_for_function("document.querySelector('.acidStage canvas')?.width >= 1800")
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
        page.wait_for_function("document.querySelector('.acidTube canvas')?.width < 800")
        page.emulate_media(reduced_motion='reduce')
        page.wait_for_timeout(250)
        # Reduced motion freezes the shader clock, but Astra can still answer.
        # Compare two frames of the same expression, excluding transitions.
        frames = {}
        for _ in range(8):
            face = screen.get_attribute('data-expression')
            frame = picture()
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
        page.emulate_media(reduced_motion='no-preference')
        screen.click()
        page.keyboard.press('Space')
        expect(page.locator('.output .state')).to_have_text('PLAYING')
        expect(stage).to_be_visible()
        page.keyboard.press('Space')
        expect(page.locator('.output .state')).to_have_text('READY')
        stage.click()
        expect(screen).to_have_attribute('data-renderer', backend)
        expect(screen).to_have_attribute('data-expression', 'ready')
        page.wait_for_timeout(250)
        assert picture() == idle, 'Projection left stale trails'
        print(backend, 'jam, resize, still frame and feedback reset verified')
        page.close()
    # Start each transport on a fresh score with projection already active.
    for shortcut in ('Shift+r', 'r'):
        page = browser.new_page(viewport={'width': 1280, 'height': 860})
        page.goto((dist / 'ACID-PAL-Chain.html').as_uri())
        screen = page.locator('.acidTube')
        stage = page.locator('.acidStage')
        state = page.locator('.output .state')
        keys = page.locator('.key.midiKeys button')
        expect(screen.locator('canvas')).to_be_visible(timeout=15000)
        expect(page.locator('.key.jamKeys button')).to_have_attribute('aria-keyshortcuts', 'Shift+R')
        screen.click()
        expect(stage).to_be_focused()
        if page.evaluate('document.fullscreenEnabled'):
            page.wait_for_function("document.fullscreenElement === document.querySelector('.acidStage')")
        page.keyboard.press(shortcut)
        expect(state).to_have_text('RECORDING', timeout=15000)
        if shortcut == 'Shift+r':
            expect(keys).to_have_attribute('aria-pressed', 'true', timeout=15000)
            expect(page.locator('.head .screen [aria-label*="Keys ready"]')).to_have_count(1)
            page.keyboard.down('g')
            expect(page.locator('.midiNote')).to_have_text('YOU · G2')
            page.keyboard.up('g')
        else:
            bar = page.locator('.head .screen [aria-label^="BAR "]')
            expect(bar).not_to_have_attribute('aria-label', bar.get_attribute('aria-label'), timeout=10000)
            expect(page.locator('.head .screen [aria-label*="Keys ready"]')).to_have_count(0)
        expect(stage).to_be_visible()
        page.keyboard.press('Escape')
        expect(stage).to_have_count(0)
        expect(screen).to_be_focused()
        expect(state).to_have_text('RECORDING')
        page.locator('.key.stop button').click()
        expect(page.locator('.key.replay button')).to_be_enabled(timeout=15000)
        print(shortcut, 'started recording in projection and stopped from the panel')
        page.close()
    browser.close()
