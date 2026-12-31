"""Check the offline score guide against the included instrument."""
from pathlib import Path
import shutil
import sys
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
console='--console' in sys.argv
patchbay='--patchbay' in sys.argv
guide='ConductorPatchbayGuide.html' if patchbay else 'ConductorConsoleGuide.html' if console else 'ConductorStudioGuide.html'
filename='Patchbay.mleko' if patchbay else 'Console.mleko' if console else 'Conductor.mleko'
score=(root/filename).read_text()
count=8 if patchbay else 3 if console else 5
errors=[]
with sync_playwright() as pw, pw.chromium.launch(executable_path=shutil.which('chromium'),
                                                  args=['--mute-audio']) as browser:
    page=browser.new_page(offline=True)
    page.on('pageerror',lambda e:errors.append(str(e.stack or e)))
    page.on('request',lambda r:errors.append(r.url[:80]))
    page.set_content((root/'evidence'/guide).read_text())
    if console or patchbay:
        with page.expect_download() as download:
            page.locator('nav a').click()
        assert download.value.suggested_filename==filename
        assert download.value.path().read_bytes()==score.encode()
    for w in (1440,1024,791,790,390,320):
        page.set_viewport_size({'width':w,'height':960})
        page.locator('nav button').first.click()
        for i in range(count):
            current=page.locator('section:visible')
            assert current.get_attribute('id')=='bank'+str(i)
            assert all(line in score for line in current.locator('code').inner_text().splitlines())
            assert current.locator('img').evaluate('e=>e.naturalWidth===1512 && e.offsetWidth>600')
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
            page.keyboard.press('ArrowRight')
        assert page.locator('#bank0').is_visible()
    if console:
        # Capture all three guide figures together for a full-size reference.
        # The figures use the actual verified player screenshots.
        page.set_viewport_size(dict(width=1968,height=842))
        page.add_style_tag(content="""
          body{width:1920px;max-width:none}
          nav,footer,article{display:none}
          header{padding:22px 0;gap:24px}
          header span{font-size:16px}
          main{display:grid;grid-template-columns:repeat(3,630px);gap:15px}
          section[hidden],section:not([hidden]){display:block;margin:20px 0}
          figure{width:630px}
          """)
        page.screenshot(path=str(root/'evidence/ConductorConsoleOverview.png'))
    assert not errors,errors
print(f'Guide passed on {count} banks and six widths, including keyboard navigation and score references.')
