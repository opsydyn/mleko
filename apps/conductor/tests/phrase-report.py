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
    p.set_content((root/'dist/Phrase-Report.html').read_text())
    p.set_default_timeout(6000)
    p.screenshot(path=str(root/'evidence/PhraseReport.png'),full_page=True)
    assert p.inner_text('#drop')=='6 ms' and p.inner_text('#breakdown')=='12 ms'
    p.click('#before')
    assert p.inner_text('#drop')=='1.978 s' and p.inner_text('#breakdown')=='3.893 s'
    p.select_option('#experiment','forward')
    assert p.inner_text('#drop')=='1.050 s'
    p.click('#after')
    assert p.inner_text('#drop')=='0.021 ms'
    p.select_option('#experiment','reverse')
    assert p.inner_text('#changes')=='3' and p.is_disabled('#before')
    p.select_option('#experiment','automatic')
    with p.expect_download() as save:
        p.click('#save')
    assert json.loads(save.value.path().read_text())==json.loads((root/'evidence/phrase-audio.json').read_text())
    for width in [320,390,812]:
        p.set_viewport_size({'width':width,'height':860})
        p.wait_for_timeout(100)
        assert p.evaluate('document.documentElement.scrollWidth===innerWidth'),width
assert not errors,errors
print('Measurement viewer passed switching, labels, responsive layout and JSON export.')

