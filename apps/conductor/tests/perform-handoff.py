"""Check the recorded stage balance across two direct changes and a Return."""
from pathlib import Path
import hashlib, json, shutil
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html = (root/'dist/Carbon-Live.html').read_bytes()
url = 'https://perform.test/handoff'
report = dict(playerSHA256=hashlib.sha256(html).hexdigest(),errors=[],network=[])
with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which("chromium"),args=['--mute-audio']) as browser:
    page = browser.new_page(offline=True,viewport=dict(width=1280,height=720))
    page.route(url,lambda r:r.fulfill(body=html,content_type='text/html'))
    page.on('pageerror',lambda e:report['errors'].append(str(e)))
    page.on('request',lambda r:report['network'].append(r.url) if r.url.startswith('http') and r.url!=url else None)
    js,wait = page.evaluate,page.wait_for_function
    page.goto(url)
    wait("()=>window.mleko?.desk && !mleko.take.read().busy && mleko.stage.last && mleko.take.read().safety.available!=null",timeout=60000)
    def desk(k):
        page.click(f'[data-desk-key="{k}"] button',timeout=8000)
    def capture(k):
        page.click(f'[data-take="{k}"] button',timeout=8000)
    def mark():
        page.wait_for_timeout(450)
        return js("""()=>({frame:mleko.take.read().frames, mix:mleko.snapshot().mix,
            mode:mleko.transport.decision().mode})""")
    page.click('#pfVideo')
    js("mleko.transport.play()")
    wait('mleko.transport.decision().canHold')
    capture('record')
    wait('mleko.take.read().seconds>.35')
    desk('hold')
    held = mark()
    assert held['mode']=='hold' and abs(mark()['mix']-held['mix'])<1e-5
    desk('manual')
    fader = 937 if held['mix']<.5 else 63
    js("""v=>{const el=document.querySelector('#mix');el.value=v;
        el.dispatchEvent(new Event('input',{bubbles:true}))}""",fader)
    manual = mark()
    assert manual['mode']=='manual' and abs(manual['mix']-fader/1000)<.00001
    desk('return')
    wait("mleko.transport.decision().mode==='auto' && !('mix.position' in mleko.trace.read().overrides)")
    wait("x=>Math.abs(mleko.snapshot().mix-x)>.12",arg=manual['mix'],timeout=8500)
    resumed = mark()
    page.wait_for_timeout(220)
    capture('stop')
    wait("mleko.take.read().status==='ready' && !mleko.take.read().busy")
    js('mleko.transport.pause()')
    take = js("mleko.take.read()")
    assert take['paired'] and not take['error'] and take['moves']>=1
    report['directions']=[held,manual,resumed]
    for point in report['directions']:
        point['stage']=js('n=>mleko.take.cinema.shot(mleko.take.sample(n)).sample.mix',point['frame'])
    print(report)
    assert abs(held['stage']-held['mix'])<.001 and abs(manual['stage']-manual['mix'])<.001
    # Compare against a nearby observation. A stamp can fall between two
    # monitor updates as the automatic crossfade advances.
    assert abs(resumed['stage']-resumed['mix'])<.08 and abs(resumed['stage']-manual['mix'])>.08
    assert not report['errors'] and not report['network']
    (root/'evidence/perform-handoff.json').write_text(json.dumps(report,indent=2)+'\n')
