"""Browser integration for the standalone player and a real loopback stream."""
import json, os, shutil, socket, subprocess
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.error import HTTPError
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
url = f'http://127.0.0.1:{port}/'
proc = subprocess.Popen(['node', 'synapse/bridge.mjs'], cwd=root,
    env=dict(os.environ, PORT=str(port)), stdin=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
try:
    assert url[:-1] in proc.stderr.readline()
    try:
        urlopen(Request(url+'events', headers={'Origin':'https://example.org'}), timeout=2)
        raise AssertionError('Cross-origin request accepted')
    except HTTPError as e:
        assert e.code == 403
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=['--mute-audio'])
        page = browser.new_page(viewport={'width':1440,'height':880})
        page.set_default_timeout(5000)
        errors, requests = [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: requests.append(r.url))
        click = page.click
        def wait(expr):
            for i in range(80):
                if page.evaluate(expr): return
                page.wait_for_timeout(50)
            raise AssertionError((expr,errors,page.inner_text("#toast")))
        def status(id, value):
            wait(f'document.getElementById("{id}").textContent.includes("{value}")')
        page.set_content((root/'dist/Synapse.html').read_text())
        status('position','PLAYING')
        click('#connect')
        assert page.is_disabled('#listen')
        page.goto(url)
        status('position','PLAYING')
        click('#play button')
        status('position','PAUSED')
        page.mouse.move(1,1)
        page.screenshot(path=root/'dist/Synapse.png')
        status('blocker','Builder holds 2')
        click('#blocker')
        wait('document.querySelector("#pick").value==="Builder"')
        click('#lanes button:last-child')
        status('blocker','Waiting on Verifier')
        click('#blocker')
        wait('document.querySelector("#pick").value==="Verifier"')
        for w,h in [(1280,720),(390,844),(1440,880)]:
            page.set_viewport_size(dict(width=w,height=h))
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            if w>400:
                assert page.evaluate('document.documentElement.scrollHeight <= innerHeight')
        page.locator('#space').click()
        wait('document.querySelector("#pick").value==="Conductor"')
        page.select_option('#pick','Scout')
        status('metrics','Context')
        page.select_option('#speed','2×')
        click('#restart button')
        wait('document.querySelector("#seek").value==="0"')
        click('#next button')
        wait('document.querySelector("#seek").valueAsNumber>0')
        click('#full')
        page.keyboard.press('Escape')
        assert page.is_visible('#pick')
        click('#audio')
        assert page.get_attribute('#audio','aria-pressed')=='true'
        click('#still')
        click('#edit')
        source=page.input_value('#code')
        page.fill('#code',source.replace('split','oops'))
        click('#apply')
        status('issue','Line 5')
        page.fill('#code',source.replace('split(ice','split(mint'))
        click('#apply')
        assert not page.is_visible('#editor')
        def upload(data):
            page.set_input_files('#file',dict(name='trial.jsonl',mimeType='text/plain',buffer=data))
        upload(b'bad')
        status('toast','Line 1')
        status('mode','DEMO')
        upload((root/'synapse/demo.jsonl').read_bytes())
        status('mode','RECORDED')
        def send(**row):
            print(json.dumps(row),file=proc.stdin,flush=True)
        send(agent='Root',at=0,type='spawn',secret='hidden')
        click('#connect')
        click('#listen')
        status('mode','LIVE INPUT')
        status('feed','Root')
        send(agent='Worker',at=800,type='spawn',parent='Root')
        send(agent='Worker',at=1200,type='tool',summary='Checking')
        status('feed','Checking')
        send(agent='Root',at=1600,type='wait',target='Worker')
        status('blocker','Worker holds 1')
        click('#play button')
        status('position','BUFFERING')
        send(agent='Worker',at=4200,type='context',load=.56)
        send(agent='Worker',at=4800,type='handoff',target='Root')
        send(agent='Worker',at=5500,type='complete',summary='Finished')
        page.wait_for_timeout(150)
        assert 'Finished' not in page.inner_text('#feed')
        click('#play button')
        status('feed','Finished')
        assert page.is_hidden('#blocker')
        page.select_option('#pick','Worker')
        status('metrics','56%')
        click('#connect')
        status('mode','CAPTURED')
        with page.expect_download() as download:
            click('#save')
        data=download.value.path().read_bytes()
        assert len(data.splitlines())==7 and b'hidden' not in data
        assert json.loads(data.splitlines()[3])['target']=='Worker'
        upload(data)
        status('mode','RECORDED')
        click('#connect')
        click('#demo')
        status('mode','DEMO')
        click('#command')
        assert page.is_visible('#commandBar')
        status('sourceTrace','43 events')
        click('#still')
        click('#audio')
        status('operator','Builder')
        status('resolve','2 waiting')
        page.locator('#space').click()
        status('operator','Conductor')
        click('#assign')
        status('assignment','Workload')
        click('#suspend')
        status('assignment','Paused')
        click('#redirect')
        box=page.locator('#space').bounding_box()
        page.mouse.click(box['x']+.207*box['width'],box['y']+.32*box['height'])
        status('operator','Scout')
        status('assignment','Workload')
        page.mouse.move(1,1)
        page.wait_for_timeout(650)
        page.screenshot(path=root/'dist/Command.png')
        click('#resolve')
        status('operator','Builder')
        status('outputs','Dependency audit')
        status('outputs','Review a report')
        for w,h in [(1280,720),(390,844),(1440,880)]:
            page.set_viewport_size(dict(width=w,height=h))
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        with page.expect_download() as exported:
            click('#reports')
        reports=json.loads(exported.value.path().read_bytes())
        assert reports[0]['entries'][0]==['Builder',31100]
        with page.expect_download() as audit:
            click('#audit')
        trail=audit.value.path().read_bytes()
        assert b'Redirect #4' in trail
        click('#command')
        status('mode','DEMO')
        upload(trail)
        status('mode','RECORDED')
        assert page.is_hidden('#console')
        page.goto('about:blank')
        page.goto(url+'#command')
        status('operator','Builder')
        assert page.is_visible('#console')
        assert all(r.startswith((url,'file:')) for r in requests), requests
        assert not errors,errors
        browser.close()
        print('Synapse offline, controls, score, stream, capture and replay passed')
finally:
    proc.terminate()
    proc.wait(timeout=5)
