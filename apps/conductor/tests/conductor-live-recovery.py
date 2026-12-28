"""Inject a missing encoder callback and verify the real recovery path."""
from pathlib import Path
import hashlib
import json
import shutil
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html = (root/'dist/Carbon-Live.html').read_bytes()
url = 'https://live.test/recovery'
report = {'playerSHA256':hashlib.sha256(html).hexdigest(),'errors':[]}
with sync_playwright() as pw, pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    page = browser.new_page(offline=True,viewport=dict(width=1470,height=1250))
    page.on('pageerror',lambda e:report['errors'].append(str(e)))
    page.route(url,lambda route:route.fulfill(body=html,content_type='text/html'))
    page.add_init_script("""(()=>{
      const native=VideoEncoder;
      let first=true;
      window.VideoEncoder=class extends native {
        constructor(callbacks){
          const drop=first;first=false;
          let seen=0;
          super({...callbacks,output:(...args)=>{
            if(drop&&seen++===2)return;
            callbacks.output(...args);
          }});
        }
      };
    })()""")
    page.goto(url)
    js,wait = page.evaluate,page.wait_for_function
    wait('()=>window.mleko?.take && !mleko.take.read().busy && mleko.stage.last',timeout=50000)
    initial=js('mleko.source')
    if page.locator('body[data-desk="perform"]').count():
        page.click('[data-desk-key="compose"] button')
    page.click('[data-trace-key="replay"] button')
    wait('mleko.trace.read().beat > 1')
    page.click('[data-take="record"] button')
    wait('mleko.take.read().status === "recording"')
    wait("mleko.take.read().film.live.status==='failed'")
    js("""()=>{traceTouch.value=738;traceTouch.dispatchEvent(new Event('input',{bubbles:true}));}""")
    wait('mleko.take.read().seconds >= 1')
    page.click('[data-take="stop"] button')
    wait('mleko.take.read().status==="ready"')
    js('mleko.transport.pause()')
    result=report['afterError']=js('mleko.take.read()')
    assert result['hasTake'] and result['paired'] and result['moves']==1 and not result['error']
    assert js('mleko.source')!=initial
    assert 'picture 2' in result['film']['error'] and not result['film']['last']
    with page.expect_download(timeout=60000) as job:
        page.click('[data-trace-key="movie"] button')
    wait('!mleko.take.read().busy')
    report['recoveredBytes']=job.value.path().stat().st_size
    film=report['recoveredMovie']=js('mleko.take.read().film')
    assert film['last']['frames']==film['frames'] and not film['error']
    assert report['recoveredBytes']==film['last']['bytes'] and not report['errors']
    page.click('[data-trace-key="live"] button')
    assert not js('mleko.take.read().film.enabled')
    (root/'evidence').mkdir(exist_ok=True)
    (root/'evidence/live-recovery.json').write_text(json.dumps(report,indent=2)+'\n')
    print('Recovered',film['frames'],'pictures, linked score and stereo')
