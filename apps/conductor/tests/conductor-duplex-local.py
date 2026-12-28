"""One continuous wall-clock minute from the offline player, including seeks."""
from pathlib import Path
import sys, hashlib, json, shutil, time
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
cinema='--cinema' in sys.argv
name='Cinema' if cinema else 'Duplex'
file = root/('dist/Carbon-'+name+'.html')
evidence = root/'evidence'
evidence.mkdir(exist_ok=True)
report = dict(playerSHA256=hashlib.sha256(file.read_bytes()).hexdigest(),errors=[],requests=[],offline=True)
with sync_playwright() as pw, pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    report['chromium']=browser.version
    page=browser.new_page(offline=True,viewport=dict(width=1460,height=1200))
    page.on('pageerror',lambda e: report['errors'].append(str(e)[:160]))
    url='https://duplex.test/local'
    page.route(url,lambda r:r.fulfill(body=file.read_bytes(),content_type='text/html'))
    page.on('request',lambda r: report['requests'].append(r.url[:100]) if r.url!=url and r.url.startswith('http') else None)
    if cinema:
        page.add_init_script("""window.showSaveFilePicker=async opt=>{
          const dir=await navigator.storage.getDirectory();
          return window.movieHandle=await dir.getFileHandle(opt.suggestedName,{create:true});
        }""")
    page.goto(url)
    wait,js=page.wait_for_function,page.evaluate
    wait('()=>window.mleko?.take && !mleko.take.read().busy && mleko.stage.last',timeout=65000)
    page.click('[data-trace-key="replay"] button')
    wait('mleko.trace.read().beat>1')
    page.click('[data-take="record"] button')
    wait('mleko.take.read().status==="recording"')
    start=time.monotonic()
    count=0
    while time.monotonic()-start<90:
        take=js('mleko.take.read()')
        assert take['linked'] and take['status']=='recording',take
        if take['seconds']>=60:break
        if count and count%50==0:
            js('mleko.transport.seek(0,mleko.deck(0).grid.secondsAt(1))')
        js('''i=>{const el=document.getElementById("traceTouch");
            el.value=(i*173+42)%1001;el.dispatchEvent(new Event('input',{bubbles:true}))}''',count)
        count+=1
        page.wait_for_timeout(200)
    page.click('[data-take="stop"] button')
    wait('mleko.take.read().status==="ready"')
    report['wallSeconds']=time.monotonic()-start
    take=report['take']=js('mleko.take.read()')
    assert take['seconds']>=60 and take['moves']==count and take['paired'] and not take['error'],report
    js('mleko.take.seek(Math.round(mleko.take.read().sampleRate*58))')
    page.click('[data-take="play"] button')
    wait('mleko.stage.last.takeFrame>mleko.take.read().sampleRate*58')
    wait('!mleko.take.read().playing',timeout=12000)
    assert not js('mleko.take.read().error')
    report['replayedTail']=True
    print('Live take',take,flush=True)
    if cinema:
        from conductor_cinema import verify_minute
        verify_minute(page,report)
    assert not report['errors'] and not report['requests'],report
    print(report)
(evidence/('conductor-'+name.lower()+'-local.json')).write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
