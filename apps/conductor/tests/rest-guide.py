"""Check all seven matched comparisons without network or audio."""
from pathlib import Path
import json
import shutil
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
rows = json.loads((evidence / 'absence.json').read_text())['baseline']
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    p = browser.new_page(offline=True,viewport=dict(width=1320,height=930))
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('request', lambda req: errors.append(req.url[:80]))
    p.set_content((root/'dist/Rest-Guide.html').read_text())
    p.screenshot(path=str(evidence / 'RestComparison.png'),full_page=True)
    for i,g in enumerate(rows):
        assert p.inner_text('#heading')=='The gap at %.2f s'%g['time']
        assert p.inner_text('#right').lower().endswith('% ripple')
        assert int(p.inner_text('#right').split('%')[0])>90
        assert p.inner_text('#left').startswith('90%')
        p.click('#next')
    p.click('[data-i="50"]')
    assert p.inner_text('#left').startswith('0%')
    p.click('[data-i="100"]')
    assert p.inner_text('#left').startswith('90%') and p.inner_text('#right').startswith('0%')
    p.click('[data-i="210"]')
    assert p.inner_text('#right').startswith('0%')
    for w in [320,390,800,850,1024,1430]:
        p.set_viewport_size(dict(width=w,height=800))
        assert p.evaluate('document.body.scrollWidth<=innerWidth'),w
    assert not errors, errors
    print(json.dumps(dict(browser=browser.version,compared=len(rows),errors=errors)))
