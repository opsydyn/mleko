"""Smoke test the actual standalone listening report and its embedded PCM."""
import json
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
evidence = root/'evidence'
data = json.loads((evidence/'timbre-dsp.json').read_text())
errors, sizes = [], []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True, viewport=dict(width=1320, height=1000))
    page.on('pageerror', lambda e: errors.append(str(e.stack or e)))
    page.on('request', lambda r: errors.append(r.url[:150]) if not r.url.startswith('blob:') else None)
    page.set_default_timeout(7000)
    js, wait, click = page.evaluate, page.wait_for_function, page.click
    js("""()=>{
      const proto=AudioBufferSourceNode.prototype;
      const start=proto.start;
      window.starts=[];
      proto.start=function(at,off,...args){
        const x=this.buffer.getChannelData(0);
        starts.push({at,off,hz:this.buffer.sampleRate,length:x.length,energy:x.reduce((s,v)=>s+v*v,0)});
        return start.call(this,at,off,...args);
      };
    }""")
    page.set_content((root/'dist/Timbre-Report.html').read_text())
    assert page.locator('#clip option').count() == len(data['clips']) == 3
    assert page.locator('#formants tbody tr').count() == len(data['formants']) == 8
    assert page.locator('#centroids tbody tr').count() == len(data['formants'])*3
    for row, measured in zip(page.locator('#formants tbody tr').all(),data['formants']):
        for k in ('dryError','wetError'):
            assert format(measured[k],'.1f') in row.inner_text()
    click('#wet')
    click('#play')
    wait('()=>Number(seek.value)>.15')
    page.keyboard.press('a')
    assert page.get_attribute('#dry','aria-pressed')=='true'
    page.keyboard.press('b')
    assert page.get_attribute('#wet','aria-pressed')=='true' and js('starts.length===2')
    page.mouse.move(2,2)
    page.screenshot(path=str(evidence/'TimbreReport.png'),full_page=True)
    for i in [1,2]:
        page.select_option('#clip',value=str(i))
        wait('()=>Number(seek.value)>.10')
        assert page.inner_text('#detail') == data['clips'][i]['detail']
    starts=js('starts')
    assert len(starts)==6
    for a,b in zip(starts[::2],starts[1::2]):
        assert a['at']==b['at'] and a['off']==b['off']==0
        assert a['hz']==b['hz']==48000 and a['length']==b['length']==128*960
        assert a['energy']>0 and b['energy']>0 and a['energy']!=b['energy']
    click('#play')
    click('#loop')
    js("()=>{seek.value=2.3;seek.dispatchEvent(new Event('input'));}")
    click('#play')
    wait("()=>play.getAttribute('aria-pressed')==='false' && Number(seek.value)===0")
    with page.expect_download() as exported:
        click('#save')
    assert json.loads(exported.value.path().read_text())==data
    click('details summary')
    for w in (320,375,390,600,768,960,1320):
        page.set_viewport_size(dict(width=w,height=790))
        page.wait_for_timeout(85)
        assert js('document.documentElement.scrollWidth<=innerWidth'),w
        sizes.append(w)
    assert not errors, errors
    report=dict(browser=browser.version,errors=errors,starts=starts,widths=sizes)
    (evidence/'timbre-report.json').write_text(json.dumps(report,indent=2)+'\n')
    print('Offline A/B reports verified',sizes)
