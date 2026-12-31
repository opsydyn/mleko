"""Check the Chain keyboard rails on the local Countercurrent page."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

dist = Path(os.getenv('ACID_PAL_DIST', Path(__file__).parent / 'dist')).resolve()
webkit = os.getenv('ACID_TEST_WEBKIT') == '1'


def check_row(page, selector):
    row = page.locator(selector)
    keys = row.locator('button:enabled')
    first, last = keys.first, keys.last
    expect(first).to_be_visible()
    assert keys.count() > 1
    stops = row.locator('button:enabled[tabindex="0"]')
    expect(stops).to_have_count(1)
    assert row.locator('button:enabled:not([tabindex])').count() == 0

    def selection():
        return keys.evaluate_all("buttons => buttons.map(b => b.getAttribute('aria-pressed'))")

    selected = selection()
    stops.focus()
    page.keyboard.press('Home')
    expect(first).to_be_focused()
    page.keyboard.press('ArrowRight')
    expect(keys.nth(1)).to_be_focused()
    page.keyboard.press('Tab')
    assert not row.locator(':focus').count()
    page.keyboard.press('Shift+Tab')
    expect(keys.nth(1)).to_be_focused()
    page.keyboard.press('End')
    expect(last).to_be_focused()
    page.keyboard.press('ArrowRight')
    expect(last).to_be_focused()
    page.keyboard.press('ArrowLeft')
    expect(keys.nth(keys.count() - 2)).to_be_focused()
    expect(stops).to_have_count(1)
    assert selection() == selected


with sync_playwright() as pw:
    browser = pw.webkit.launch() if webkit else pw.chromium.launch(channel='chrome', args=['--mute-audio'])
    page = browser.new_page(viewport={'width': 1680, 'height': 960})
    page.goto((dist / 'ACID-PAL-Chain.html').as_uri())
    page.locator('.key.edit button').click()
    for selector in ('.padRail', '.barRail', '.scoreRoll'):
        check_row(page, selector)

    # On a partial page the last enabled bar is the End destination.
    forward = page.locator('.key.forward button')
    for _ in range(16):
        if forward.is_disabled():
            break
        forward.click()
    expect(forward).to_be_disabled()
    expect(page.locator('.barRail button:enabled')).to_have_count(8)
    check_row(page, '.barRail')

    # A wrapped rail moves by one visual row. Focus alone never edits a step.
    page.set_viewport_size({'width': 390, 'height': 840})
    steps = page.locator('.scoreRoll button')
    steps.first.focus()
    page.keyboard.press('ArrowDown')
    expect(steps.nth(8)).to_be_focused()
    page.keyboard.press('Enter')
    expect(steps.nth(8)).to_have_attribute('aria-pressed', 'true')
    page.keyboard.press('ArrowUp')
    expect(steps.first).to_be_focused()
    expect(steps.nth(8)).to_have_attribute('aria-pressed', 'true')
    page.keyboard.press('Space')
    expect(steps.first).to_have_attribute('aria-pressed', 'true')
    browser.close()
    print('Pattern, bar and step keyboard checks passed.')
