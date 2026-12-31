"""Browser-to-HTTP Cognition integration, no external model calls."""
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
        self.send_response(200)
        self.end_headers()
        if data['phase']=='Plan':
            output=json.dumps({'tasks':[dict(slot=2,instruction='Design the mix',after=[])]})
        else:
            items={
                'Draft':('Sub bass placement','Keep bass in stereo.','Check low frequencies on headphones and loudspeakers.'),
                'Review':('Vocal balance','Lower the vocal volume.','Compare vocals against the rhythm section at matched loudness.'),
                'Final':('Delay timing','Set delay to 300 ms.','Synchronise the delay return to the beat.')}
            title,body,quote=items[data['phase']]
            output=quote+'\nDISCOVERY '+json.dumps(dict(title=title,body=body,quote=quote))
        self.wfile.write(json.dumps(dict(type='result',text=output)).encode())

mock=ThreadingHTTPServer(('127.0.0.1',0),Provider)
threading.Thread(target=mock.serve_forever,daemon=True).start()
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port=sock.getsockname()[1]
with tempfile.TemporaryDirectory() as tmp:
    config=Path(tmp)/'agents.json'
    config.write_text(json.dumps([dict(name=name,kind='agent',model=name,url=f'http://127.0.0.1:{mock.server_port}/step')
        for name in ['Director','Scout','Designer','Critic','Editor']]))
    proc=subprocess.Popen(['node','synapse/cognition/server.mjs',str(config)],cwd=root,
        env=dict(os.environ,PORT=str(port),SYNAPSE_COGNITION_DIR=tmp),stderr=subprocess.PIPE,text=True)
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
            click('#browse')
            page.fill('#heading','Bass translation')
            page.fill('#bodyNote','Keep the low end in mono.')
            click('#storeNote')
            status('feedback','saved')
            click('#newNote')
            page.fill('#bodyNote','Keep bass in stereo.')
            status('previewCheck','Possible conflict')
            click('#leave')
            click('#edit')
            code=page.input_value('#code')
            page.fill('#code',code.replace('approval human','approval automatic'))
            click('#apply');status('issue','Line')
            page.fill('#code',code.replace('iterations 2','iterations 1'))
            click('#apply')
            page.fill('#brief','Balance this mix')
            click('#start');click('#accept')
            status('mode','DONE')
            assert len(calls)==4
            assert not any('Bass translation' in c['prompt'] or 'Sub bass placement' in c['prompt'] for c in calls)
            status('review','3')
            click('#review')
            status('claimTitle','Sub bass placement')
            status('judgement','Possible conflict')
            assert page.is_disabled('#approve')
            page.mouse.move(1,1)
            page.screenshot(path=root/'dist/Synapse-Cognition.png')
            click('#reject')
            status('claimTitle','Vocal balance')
            click('#approve')
            status('claimTitle','Delay timing')
            click('#reject')
            page.locator('#inbox').wait_for(state='hidden')
            click('#browse')
            status('noteTitle','Vocal balance')
            assert page.locator('#matches button').count()==2
            page.fill('#search','reduce voice level')
            status('matches','Vocal balance')
            assert page.locator('#matches button').count()==1
            status('assessment','Confidence')
            click('#leave')
            with page.expect_download() as exported: click('#save')
            log=exported.value.path().read_text()
            assert 'Bass translation' not in log and 'Vocal balance' not in log
            for w,h in [(1280,720),(390,844)]:
                page.set_viewport_size(dict(width=w,height=h))
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            click('#clear');click('#accept')
            status('mode','SCORE PREVIEW')
            assert not errors,errors
            browser.close()
            print('Cognition review, conflicts, semantic search and trace passed')
    finally:
        gate.set()
        proc.terminate();proc.wait(timeout=5)
        mock.shutdown()
