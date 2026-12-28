"""Browser-to-HTTP Ensemble integration, no external model calls."""
import json, os, shutil, socket, subprocess, tempfile, threading, time
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
calls=[]
gate=threading.Event()
class Provider(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_POST(self):
        data=json.loads(self.rfile.read(int(self.headers['content-length'])))
        calls.append(data)
        if data['model']=='Scout':
            self.send_error(503)
            return
        self.send_response(200)
        self.end_headers()
        if data['phase']=='Draft':
            gate.wait(18)
        output={'Draft':'Private proposal','Review':'Private findings','Final':'Private answer'}[data['phase']]
        self.wfile.write(json.dumps(dict(type='result',text=output)).encode())

mock=ThreadingHTTPServer(('127.0.0.1',0),Provider)
threading.Thread(target=mock.serve_forever,daemon=True).start()
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port=sock.getsockname()[1]
with tempfile.TemporaryDirectory() as tmp:
    config=Path(tmp)/'agents.json'
    config.write_text(json.dumps([dict(name=name,kind='agent',model=name,url=f'http://127.0.0.1:{mock.server_port}/step')
        for name in ['Scout','Designer','Critic','Editor']]))
    proc=subprocess.Popen(['node','synapse/ensemble/server.mjs',str(config)],cwd=root,
        env=dict(os.environ,PORT=str(port)),stderr=subprocess.PIPE,text=True)
    try:
        private=proc.stderr.readline().strip().split()[-1]
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio'])
            page=browser.new_page(viewport={'width':1440,'height':880})
            page.set_default_timeout(6000)
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(private)
            def status(id,text):
                page.locator('#'+id).filter(has_text=text).wait_for(state='visible')
            click=page.click
            status('mode','SCORE PREVIEW')
            click('#edit')
            code=page.input_value('#code')
            page.fill('#code',code.replace('Review by 3','Review by 4'))
            click('#apply')
            status('issue','separate agent')
            page.fill('#code',code.replace('90s','60s'))
            click('#apply')
            page.fill('#brief','Private objective')
            click('#start')
            status('question','6 provider calls')
            assert not calls
            click('#accept')
            status('sourceTrace','3 calls')
            click('#pool button:first-child')
            status('provider','Editor')
            page.mouse.move(1,1)
            page.wait_for_timeout(300)
            page.screenshot(path=root/'dist/Synapse-Ensemble.png')
            click('#pause')
            status('mode','PAUSED')
            gate.set()
            status('sourceTrace','2 of 4 complete')
            assert len(calls)==3
            click('#resume')
            status('mode','DONE')
            status('result','Private answer')
            assert len(calls)==5 and 'Private findings' in calls[-1]['prompt']
            with page.expect_download() as exported: click('#save')
            log=exported.value.path().read_text()
            assert 'handoff' in log and 'Reassigned' in log and 'Private' not in log
            for w,h in [(1280,720),(390,844)]:
                page.set_viewport_size(dict(width=w,height=h))
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            click('#clear');click('#accept')
            status('mode','SCORE PREVIEW')
            assert not errors,errors
            browser.close()
            print('Ensemble score, provider fallback, pause, review, final and export passed')
    finally:
        gate.set()
        proc.terminate();proc.wait(timeout=5)
        mock.shutdown()
