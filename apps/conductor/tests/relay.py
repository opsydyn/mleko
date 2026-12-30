"""Offline integration with three provider wire formats, no model credentials."""
import json, os, shutil, socket, subprocess, tempfile, threading, time
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import urlopen, Request
from urllib.error import HTTPError
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
calls = []
gate = threading.Event()

class Provider(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_POST(self):
        data=json.loads(self.rfile.read(int(self.headers['content-length'])))
        calls.append((self.path,data))
        if self.path=='/agent':
            assert data['prompt']=='private brief 3'
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"type":"progress","value":0.6}\n')
            self.wfile.flush()
            if data['phase']=='Outline': time.sleep(1.3)
            self.wfile.write(b'{"type":"result","text":"Agent output"}\n')
            return
        assert 'private brief' in data['messages'][0]['content']
        assert not data['stream']
        text='Response '+str(len(calls))
        if self.path=='/openai':
            assert self.headers['authorization']=='Bearer local-test'
            gate.wait(12)
            body={'choices':[{'finish_reason':'stop','message':{'content':text}}]}
        elif self.path=='/anthropic':
            assert self.headers['x-api-key']=='local-test'
            assert data['messages'][1]['content']=='Response 1'
            body={'stop_reason':'end_turn','content':[{'type':'text','text':text}]}
        else:
            assert self.path=='/ollama'
            body={'done':True,'message':{'content':text}}
        time.sleep(.2)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

mock=ThreadingHTTPServer(('127.0.0.1',0),Provider)
threading.Thread(target=mock.serve_forever,daemon=True).start()
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port=sock.getsockname()[1]
with tempfile.TemporaryDirectory() as tmp:
    config=Path(tmp)/'agents.json'
    config.write_text(json.dumps([dict(name=name,kind=kind,model='test',keyEnv='RELAY_TEST',
        url=f'http://127.0.0.1:{mock.server_port}/{kind}') for name,kind in
        [('Scout','openai'),('Scribe','anthropic'),('Verifier','ollama'),('Studio','agent')]]))
    proc=subprocess.Popen(['node','synapse/relay/server.mjs',str(config)],cwd=root,
        env=dict(os.environ,PORT=str(port),RELAY_TEST='local-test'),stderr=subprocess.PIPE,text=True)
    try:
        private=proc.stderr.readline().strip().split()[-1]
        url,token=private.split('#')
        for path,headers,code in [('state?from=0',{},401),('command',{'Origin':'https://example.org','Authorization':'Bearer '+token},403)]:
            try:
                urlopen(Request(url+path,headers=headers),timeout=2)
                raise AssertionError('Request unexpectedly accepted')
            except HTTPError as e:
                assert e.code==code
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio'])
            page=browser.new_page(viewport={'width':1440,'height':880})
            page.set_default_timeout(6000)
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(private)
            def status(id,text):
                page.locator('#'+id).filter(has_text=text).wait_for(state='visible')
            status('operator','Scout')
            assert page.url==url and not calls
            click=page.click
            page.fill('#brief','private brief')
            click('#assign')
            assert not calls
            click('#accept')
            status('state','Outline')
            click('#pause')
            status('state','Pausing')
            gate.set()
            status('state','Paused')
            assert len(calls)==1
            click('#redirect')
            box=page.locator('#space').bounding_box()
            page.mouse.click(box['x']+.207*box['width'],box['y']+.32*box['height'])
            status('details','anthropic')
            click('#accept')
            status('operator','Scribe')
            status('result','Response 3')
            page.mouse.move(1,1)
            page.screenshot(path=root/'dist/Relay.png')
            click('#pool button:nth-child(3)')
            page.fill('#brief','private brief 2')
            click('#assign');click('#accept')
            status('result','Response 6')
            assert [r[0] for r in calls]==['/openai','/anthropic','/anthropic']+['/ollama']*3
            click('#pool button:last-child')
            page.fill('#brief','private brief 3')
            click('#assign');click('#accept')
            status('state','20%')
            status('result','Agent output')
            assert calls[-1][1]['outputs']==['Agent output','Agent output']
            with page.expect_download() as exported: click('#save')
            log=exported.value.path().read_text()
            assert 'handoff' in log and not any(s in log for s in ['private','Response','local-test',token])
            for w,h in [(1280,720),(390,844)]:
                page.set_viewport_size(dict(width=w,height=h))
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert not errors,errors
            browser.close()
            print('Relay browser, three provider formats and streaming agent protocol passed')
    finally:
        gate.set()
        proc.terminate();proc.wait(timeout=5)
        mock.shutdown()
