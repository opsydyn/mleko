"""Browser-to-HTTP Reasoning integration, no external model calls."""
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
                'Draft':('question','Room acoustics','Does the room exaggerate cancellation?'),
                'Review':('challenge','Off-axis cancellation','The side seats lost 6 dB at the crossover.'),
                'Final':('experiment','Matched listening test','Compare both configurations blind at matched volume.')}
            kind,title,body=items[data['phase']]
            output=body+'\nDISCOVERY '+json.dumps(dict(kind=kind,target=1,title=title,body=body,quote=body))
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
    proc=subprocess.Popen(['node','synapse/reasoning/server.mjs',str(config)],cwd=root,
        env=dict(os.environ,PORT=str(port),SYNAPSE_REASONING_DIR=tmp),stderr=subprocess.PIPE,text=True)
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
            page.fill('#code',code.replace('access local','access approved').replace('iterations 2','iterations 1'))
            click('#apply')
            click('#browse')
            page.fill('#heading','Bass translation')
            page.fill('#bodyNote','Keep the low end in mono.')
            page.check('#share')
            click('#storeNote')
            status('feedback','saved')
            click('#attach')
            click('#leave')
            page.fill('#brief','Evaluate bass translation across the venue')
            click('#start');click('#accept')
            status('mode','DONE')
            assert len(calls)==4 and all('Bass translation' in c['prompt'] for c in calls)
            status('review','3')
            click('#review')
            for title in ['Room acoustics','Off-axis cancellation','Matched listening test']:
                status('claimTitle',title)
                status('relation','Bass translation')
                assert not page.is_visible('#mayShare')
                click('#approve')
            page.locator('#inbox').wait_for(state='hidden')
            click('#clear');click('#accept')
            status('mode','SCORE PREVIEW')
            click('#browse')
            page.get_by_role('button',name='Bass translation',exact=True).click()
            status('trail','Contested')
            assert page.is_disabled('#attach')
            page.mouse.move(1,1)
            page.wait_for_timeout(400)
            page.screenshot(path=root/'dist/Synapse-Reasoning.png')
            click('#newNote')
            page.select_option('#kind','support')
            page.fill('#heading','Centre seats')
            page.fill('#bodyNote','The centre seats retained a flat response.')
            click('#storeNote')
            status('feedback','saved')
            status('trail','Open')
            click('#trail .challenge')
            status('noteTitle','Off-axis cancellation')
            for w,h in [(1280,720),(390,844)]:
                page.set_viewport_size(dict(width=w,height=h))
                assert page.evaluate('document.querySelector("#library").scrollWidth <= document.querySelector("#library").clientWidth+1')
            click('#leave')
            assert not errors,errors
            browser.close()
            print('Reasoning review, evidence graph, recall hold and mobile layout passed')
    finally:
        gate.set()
        proc.terminate();proc.wait(timeout=5)
        mock.shutdown()
