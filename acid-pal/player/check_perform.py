"""Run a Countercurrent Perform regression in a fresh muted Chrome context per size."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

dist = Path(os.getenv('ACID_PAL_DIST', Path(__file__).parent / 'dist')).resolve()
studio = (dist / 'ACID-PAL-Chain.html').as_uri()
sizes = [(1280, 860), (1440, 900), (1679, 960), (1680, 960), (1854, 998),
         (1280, 720), (1366, 768), (820, 850), (800, 560)]


def key(page, name):
    return page.locator(f'.key.{name} button')


def panel(page, phase, reference=None):
    # Sample in one layout pass. Check every visible button/knob for collisions,
    # then compare the physical playing positions with those before recording.
    bounds = page.evaluate("""() => {
        const root = document.documentElement
        if (root.scrollWidth > innerWidth || root.scrollHeight > innerHeight || scrollX || scrollY)
            throw Error('Scrollable panel: ' + root.scrollWidth + '×' + root.scrollHeight)
        const controls = []
        const positions = {}
        for (const el of document.querySelectorAll('button, [role=slider]')) {
            if (!el.checkVisibility({visibilityProperty:true})) continue
            const rect = el.getBoundingClientRect()
            const name = el.getAttribute('aria-label') || el.innerText
            if (rect.left < 0 || rect.top < 0 || rect.right > innerWidth || rect.bottom > innerHeight)
                throw Error(name + ' outside viewport')
            for (const [other, r] of controls) {
                if (rect.left < r.right && r.left < rect.right &&
                    rect.top < r.bottom && r.top < rect.bottom)
                    throw Error(name + ' overlaps ' + other)
            }
            controls.push([name, rect])
        }
        for (const [selector, count] of [
            ['.key.stop button', 1], ['.padRail button', 16],
            ['.astraStrip [role=slider]', 6], ['.playerStrip [role=slider]', 6],
        ]) {
            const visible = [...document.querySelectorAll(selector)].filter(el =>
                el.checkVisibility({visibilityProperty:true}))
            if (visible.length !== count) throw Error(selector + ': expected ' + count + ', got ' + visible.length)
            positions[selector] = visible.map(el => {
                const {x, y, width, height} = el.getBoundingClientRect()
                return [x, y, width, height]
            })
        }
        return positions
    }""")
    if reference:
        for selector, boxes in bounds.items():
            for index, (before, after) in enumerate(zip(reference[selector], boxes)):
                assert before == after, (phase, selector, index, before, after)
    return bounds


def jam(page):
    expect(key(page, 'perform')).to_have_attribute('aria-pressed', 'true')
    launch = key(page, 'jamKeys')
    expect(launch).to_be_enabled()
    before = panel(page, 'ready')
    for _ in range(5):
        page.keyboard.press('Tab')
        if launch.evaluate('el => el === document.activeElement'):
            break
    expect(launch).to_be_focused()
    page.keyboard.press('Enter')
    state = page.locator('.output .state')
    expect(state).to_have_text('RECORDING', timeout=15000)
    expect(key(page, 'midiKeys')).to_have_attribute('aria-pressed', 'true', timeout=15000)
    panel(page, 'jam', before)
    page.keyboard.down('g')
    expect(page.locator('.midiNote')).to_have_text('YOU · G2')
    panel(page, 'G2', before)
    page.keyboard.up('g')
    key(page, 'momentMark').click()
    expect(page.locator('.momentQueue')).to_have_text('QUEUED · 01')
    panel(page, 'keep bar', before)

    # A partial bar cannot be kept. Wait for the real transport to cross a downbeat.
    bar = page.locator('.head .screen [aria-label^="BAR "]')
    expect(bar).not_to_have_attribute('aria-label', bar.get_attribute('aria-label'), timeout=10000)
    key(page, 'stop').click()
    expect(key(page, 'replay')).to_be_enabled(timeout=15000)
    expect(page.locator('.momentCount')).to_have_text('MOMENTS · 01')
    panel(page, 'take', before)
    key(page, 'clear').click()
    panel(page, 'confirm clear', before)
    key(page, 'cancelClear').click()
    expect(key(page, 'cancelClear')).to_be_hidden()
    key(page, 'replay').click()
    expect(state).to_have_text('REPLAY', timeout=15000)
    panel(page, 'replay', before)
    key(page, 'stop').click()
    expect(key(page, 'replay')).to_be_enabled()


def controls(page):
    # Assistive activation must toggle once. Physical keys and clicks must not echo.
    solo = key(page, 'playerSolo')
    for method, pressed in [('assistive', 'true'), ('click', 'false'), ('Space', 'true'), ('Enter', 'false')]:
        if method == 'assistive':
            solo.evaluate('el => el.click()')
        elif method == 'click':
            solo.click()
        else:
            solo.press(method)
        expect(solo).to_have_attribute('aria-pressed', pressed)
    for mode, control in [('edit', 'undo'), ('review', 'history'), ('perform', 'jamKeys')]:
        key(page, mode).click()
        expect(key(page, mode)).to_have_attribute('aria-pressed', 'true')
        expect(key(page, control)).to_be_visible()

    for name in ['Astra Level', 'Player Level']:
        level = page.get_by_role('slider', name=name, exact=True)
        # A reset to unity would go unnoticed at the default level.
        initial = level.get_attribute('aria-valuenow')
        level.press('ArrowDown')
        expect(level).not_to_have_attribute('aria-valuenow', initial)
        chosen = level.get_attribute('aria-valuenow')
        assert 0 < float(chosen) < float(initial), name
        level.dblclick()
        page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
        expect(level).to_have_attribute('aria-valuenow', chosen)

    key(page, 'record').press('Space')
    expect(page.locator('.output .state')).to_have_text('RECORDING', timeout=15000)
    key(page, 'stop').click()
    expect(key(page, 'replay')).to_be_enabled(timeout=15000)


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--mute-audio', '--disable-audio-output'])
    for check, (width, height) in [(jam, size) for size in sizes] + [(controls, sizes[0])]:
        print(check.__name__, width, height, flush=True)
        page = browser.new_page(viewport={'width': width, 'height': height})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(studio)
        expect(key(page, 'play')).to_be_enabled(timeout=20000)
        check(page)
        assert not errors, errors
        page.close()
    browser.close()
    print('Perform layout, duet, Keep Bar, cancel, replay, mode, level and keyboard checks passed.')
