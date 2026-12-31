"""Check both traces in the offline verification report, including phone widths."""
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

folder = Path(__file__).resolve().parents[1]/'evidence'
errors = []
with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which('chromium'), args=['--mute-audio']) as browser:
    page = browser.new_page(offline=True, viewport={'width':1100, 'height':860})
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda r: errors.append(r.url[:80]))
    page.set_content((folder/'ConductorRealtime.html').read_text())
    for width in [1100, 720, 390, 320]:
        page.set_viewport_size({'width':width,'height':860})
        for leader in 'AB':
            page.locator('label[for='+leader.lower()+']').click()
            assert page.locator('article:visible').get_attribute('id')=='run'+leader
            assert page.locator('article:visible path').get_attribute('d').count('M')==90
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            if width==1100 and leader=='A':
                page.screenshot(full_page=True,path=folder/'ConductorRealtime.png')
assert not errors,errors
print('Report passed at four widths with each deck selected.')
