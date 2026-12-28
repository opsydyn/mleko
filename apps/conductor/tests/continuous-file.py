"""Serve only the standalone artifact at a temporary loopback address."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import hashlib, json, shutil, threading

root = Path(__file__).resolve().parents[1]
html = (root/'dist/Carbon-Live.html').read_bytes()
report = dict(playerSHA256=hashlib.sha256(html).hexdigest(),
              loopback=True, errors=[], remote=[])


class Player(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path!='/Carbon-Live.html':
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type','text/html')
        self.send_header('Content-Length',str(len(html)))
        self.end_headers()
        self.wfile.write(html)


with ThreadingHTTPServer(('127.0.0.1',0),Player) as server, sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which("chromium"), args=['--mute-audio']) as browser:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url='http://127.0.0.1:'+str(server.server_port)+'/Carbon-Live.html'
    report['version'] = browser.version
    page = browser.new_page(viewport=dict(width=1440,height=900))
    page.on('pageerror', lambda e:report['errors'].append(str(e)))
    def local(route):
        if route.request.url==url:
            route.continue_()
        elif route.request.url.startswith(('http:', 'https:')):
            report['remote'].append(route.request.url)
            route.abort()
        else:
            route.continue_()
    page.route('**/*',local)
    page.goto(url)
    page.wait_for_function('''()=>window.mleko?.take && !mleko.take.read().busy &&
       mleko.stage.last && mleko.take.read().safety.available!=null''', timeout=65000)
    report['decks'] = page.evaluate('[0,1].map(i=>mleko.deck(i).name)')
    report['safetyAvailable'] = page.evaluate('mleko.take.read().safety.available')
    assert all(report['decks'])
    page.evaluate('mleko.transport.play(0)')
    page.wait_for_function('mleko.transport.state(0).time>.35')
    page.evaluate('mleko.transport.pause()')
    report['stats'] = page.evaluate('mleko.transport.stats')
    assert report['stats']['launches']>0
    assert not report['errors'] and not report['remote'],report
    server.shutdown()
(root/'evidence/continuous-file.json').write_text(json.dumps(report,indent=2)+'\n')
print(report)
