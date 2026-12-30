"""Check the self-contained live-run report with networking disabled."""
import json
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
errors=[]
with sync_playwright() as pw, pw.chromium.launch(executable_path=shutil.which('chromium'),
                                                args=['--mute-audio']) as browser:
    page=browser.new_page(offline=True,viewport={'width':1320,'height':1080})
    page.on('pageerror',lambda e:errors.append(str(e.stack or e)))
    page.on('request',lambda r:errors.append(r.url[:80]))
    page.set_default_timeout(5000)
    page.set_content((evidence/'Endurance.html').read_text())
    page.wait_for_selector('#tiles rect')
    for name in 'AB':
        page.click('#lead'+name)
        run=json.loads((evidence/('endurance-'+name+'.json')).read_text())
        decisions=[d for d in run['decisions'] if d['sec']<=run['seconds']]
        assert page.locator('#tiles rect').count()==4*len(decisions)
        assert page.locator('#tiles path').count()==decisions[-1]['loop']
        def verify(d):
            assert page.locator('.source').all_text_contents()==[['A','B','A + B','Rest'][i] for i in d['sources']]
            assert page.inner_text('#event').endswith(d['section'].capitalize()+' · '+'AB'[d['focus']])
        page.focus('#scrub')
        page.keyboard.press('Home')
        verify(decisions[0])
        for d in decisions[1:4]:
            page.keyboard.press('ArrowRight')
            verify(d)
        page.click('#next')
        verify(next(d for d in decisions if d['loop']==1))
        page.focus('#scrub')
        page.keyboard.press('End')
        verify(decisions[-1])
    page.click('#leadA')
    page.mouse.move(0,0)
    for w in [1320,1024,802,768,590,420,390,320]:
        page.set_viewport_size({'width':w,'height':920})
        assert page.evaluate("""()=>document.documentElement.scrollWidth<=innerWidth &&
          document.querySelector('#tiles').getBoundingClientRect().width>120 &&
          document.querySelector('#event').scrollWidth<=document.querySelector('#event').clientWidth+1"""),w
        if w in [1320,390]:
            page.screenshot(path=str(evidence/('Endurance'+('Phone' if w==390 else '')+'.png')),full_page=True)
    page.click('summary')
    assert page.is_visible('#method') and page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not errors, errors
print('Offline report passed both timelines, loop navigation, keyboard input and 8 widths.')
