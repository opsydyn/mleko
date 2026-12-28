"""Exercise the standalone measurement viewer without network access."""
import json,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
errors=[]
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as b:
    p=b.new_page(offline=True,viewport={'width':1320,'height':1000})
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda r:errors.append(r.url[:96]) if not r.url.startswith('blob:') else None)
    p.set_content((root/'dist/Lock-Report.html').read_text())
    p.set_default_timeout(6000)
    assert '89 pairs' in p.inner_text('#caption')
    p.screenshot(path=str(root/'evidence/LockReport.png'),full_page=True)
    p.locator('#seek').evaluate("e=>{e.value=48;e.dispatchEvent(new Event('input'))}")
    assert p.inner_text('#gapValue')=='Rest'
    p.click('#clicks')
    assert '97 pairs' in p.inner_text('#caption') and p.inner_text('#gapValue').endswith('ms')
    p.hover('#tempo',position={'x':51,'y':28})
    assert p.input_value('#seek')=='0'
    with p.expect_download() as save:
        p.click('#export')
    assert json.loads(save.value.path().read_text())==json.loads((root/'evidence/lock-audio.json').read_text())
    for width in [320,390,812]:
        p.set_viewport_size({'width':width,'height':860})
        p.wait_for_timeout(100)
        assert p.evaluate('document.documentElement.scrollWidth===innerWidth'),width
assert not errors,errors
print('Measurement viewer passed switching, cursor, responsive layout and JSON export.')

