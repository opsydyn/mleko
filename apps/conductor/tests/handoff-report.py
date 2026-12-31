"""Exercise all controls in the standalone Handoff report without network access."""
import json
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
audio = json.loads((root/'evidence/handoff-audio.json').read_text())
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    p = browser.new_page(offline=True, viewport={'width':1320,'height':1000})
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('request', lambda r: errors.append(r.url[:95]) if not r.url.startswith('blob:') else None)
    p.set_default_timeout(5000)
    p.set_content((root/'dist/Handoff-Report.html').read_text())
    p.screenshot(path=str(root/'evidence/HandoffReport.png'), full_page=True)
    assert p.get_attribute('#forward','aria-pressed') == 'true'
    assert p.inner_text('#stage') == 'Midpoint'
    for i,key in enumerate(('pulses','transfer')):
        row = p.locator('#timing tbody tr').nth(i).locator('td').all_inner_texts()
        assert row[1:] == [str(len(audio[key]['pairs'])), f"{audio[key]['maxGapMs']:.3f}"]
    for i,(a,b) in enumerate((('earlyLeadDb','incomingDb'), ('outgoingDb','lateLeadDb'))):
        row = p.locator('#bass tbody tr').nth(i).locator('td').all_inner_texts()
        for value,key in zip(row[1:],(a,b)):
            assert abs(float(value.replace('−','-'))-audio['bass'][key]) <= .005
    checked = 0
    for number,mode in enumerate(('forward','reverse','matched')):
        run = audio['runs'][mode]
        p.click('#'+mode)
        assert p.get_attribute('#'+mode,'aria-pressed') == 'true'
        assert p.locator('#plot circle').count() == sum(
            w[key] is not None for w in run['windows'] for key in ('levelA','levelB','hzA','hzB'))
        result = p.locator('#results tbody tr').nth(number).locator('td').all_inner_texts()
        assert abs(float(result[3].replace('−','-'))-run['landingErrorCents']) < .0005
        assert result[2] == f"{run['windows'][-1]['hz'+'AB'[run['to']]]:.2f}"
        for j,w in enumerate(run['windows']):
            p.locator('#pick button').nth(j).click()
            assert p.inner_text('#time') == f"{w['time']} s"
            assert p.locator('#pick button[aria-pressed=true]').count() == 1
            for d,ch in enumerate('AB'):
                meter=p.locator('#meter tbody tr').nth(d).locator('td').all_inner_texts()
                hz = w['hz'+ch]
                assert meter == [ch, f"{100*w['level'+ch]:.1f}%", '—' if hz is None else f"{hz:.2f}"]
            value = p.inner_text('#gap').replace('−','-')
            if w['gapCents'] is None:
                assert value == '—'
            else:
                assert abs(float(value)-w['gapCents']) < .0005
            checked += 1
        for key,i in [('Home',0),('ArrowRight',1),('End',-1),('ArrowLeft',-2)]:
            p.keyboard.press(key)
            assert p.inner_text('#time') == f"{run['windows'][i]['time']} s"
    with p.expect_download() as download:
        p.click('#save')
    assert json.loads(download.value.path().read_text()) == audio
    for width in (320,390,611,850,891,1051):
        p.set_viewport_size({'width':width,'height':880})
        p.wait_for_timeout(60)
        for mode in ('matched','forward','reverse'):
            p.click('#'+mode)
            assert p.evaluate('document.documentElement.scrollWidth===innerWidth'), width
            p.locator('#pick button').first.click()
            p.locator('#pick button').last.click()
            assert p.inner_text('#stage') == 'After drop'
assert not errors, errors
print('Handoff report passed all',checked,'windows, timing, bass, keyboard, JSON and six responsive checks.')
