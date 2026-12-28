"""Check the offline score guide against the included instrument."""
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
score=(root/'Conductor.mleko').read_text()
errors=[]
with sync_playwright() as pw, pw.chromium.launch(executable_path=shutil.which('chromium'),
                                                  args=['--mute-audio']) as browser:
    page=browser.new_page(offline=True)
    page.on('pageerror',lambda e:errors.append(str(e.stack or e)))
    page.on('request',lambda r:errors.append(r.url[:80]))
    page.set_content((root/'evidence/ConductorStudioGuide.html').read_text())
    for w in (1440,1024,791,790,390,320):
        page.set_viewport_size({'width':w,'height':960})
        page.locator('nav button').first.click()
        for i in range(5):
            current=page.locator('section:visible')
            assert current.get_attribute('id')=='bank'+str(i)
            assert all(line in score for line in current.locator('code').inner_text().splitlines())
            assert current.locator('img').evaluate('e=>e.naturalWidth===1512 && e.offsetWidth>600')
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
            page.keyboard.press('ArrowRight')
        assert page.locator('#bank0').is_visible()
    assert not errors,errors
print('Guide passed on five banks and six widths, including keyboard navigation and score references.')
