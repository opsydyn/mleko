"""Exercise disconnected report controls against the recorded PCM evidence."""
import json
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
audio = json.loads((root / 'evidence/harmony-audio.json').read_text())
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    p = browser.new_page(offline=True, viewport={'width': 1320, 'height': 1000})
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('request', lambda r: errors.append(r.url[:96]) if not r.url.startswith('blob:') else None)
    p.set_default_timeout(5000)
    p.set_content((root / 'dist/Harmony-Report.html').read_text())
    p.screenshot(path=str(root / 'evidence/HarmonyReport.png'), full_page=True)
    assert p.get_attribute('#forward', 'aria-pressed') == 'true'
    assert f"{audio['combined']['maxGapCents']:.2f} cents" in p.inner_text('#combined')
    assert 'D major' in p.inner_text('#keys') and 'B major' in p.inner_text('#keys')
    assert '−2 semitones' in p.inner_text('#shifts')
    assert float(p.inner_text('#beat')) == audio['pulse']['maxBeatGapMs']
    assert p.locator('#pulsePlot [stroke-opacity]').count() == len(audio['pulse']['gapsMs'])
    for mode in ['control', 'reverse', 'forward']:
        p.click('#' + mode)
        assert p.get_attribute('#' + mode, 'aria-pressed') == 'true'
        rows = audio['automatic'][mode]['windows']
        gap = max(abs(v) for row in rows for v in row['gapCents'])
        assert p.inner_text('#gap') == f'{gap:.3f}'
        assert p.locator('#pitchPlot [stroke-opacity]').count() == 3 * len(rows)
        for index, row in enumerate(rows):
            p.locator('#pick button').nth(index).click()
            assert p.inner_text('#window') == str(row['time']) + ' s'
            assert p.locator('#pick button').nth(index).get_attribute('aria-pressed') == 'true'
            for i in range(3):
                result = p.locator('#measure tbody tr').nth(i).locator('td').all_inner_texts()
                assert result[1:] == [f"{row['hzA'][i]:.2f}", f"{row['hzB'][i]:.2f}",
                                      f"{row['gapCents'][i]:+.3f}".replace('-', '−')]
        if mode == 'reverse':
            assert '+2 semitones' in p.inner_text('#shifts')
    with p.expect_download() as download:
        p.click('#save')
    assert json.loads(download.value.path().read_text()) == audio
    for width in [320, 390, 812, 850, 1024]:
        p.set_viewport_size({'width': width, 'height': 880})
        p.wait_for_timeout(75)
        for mode in ['control', 'forward', 'reverse']:
            p.click('#' + mode)
            assert p.evaluate('document.documentElement.scrollWidth === innerWidth'), width
            p.locator('#pick button').first.click()
            p.locator('#pick button').last.click()
            assert p.inner_text('#window') == '14 s'
assert not errors, errors
print('Harmony report passed offline rendering, all 54 comparisons, JSON export and five viewport checks.')
