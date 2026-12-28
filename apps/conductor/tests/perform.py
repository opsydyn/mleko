"""Offline desk, audience, loop correction and portable session integration."""
from pathlib import Path
import base64, tempfile, hashlib, json, shutil
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html = (root/'dist/Carbon-Live.html').read_bytes()
evidence = root/'evidence'
url = 'https://perform.test/'
report = dict(playerSHA256=hashlib.sha256(html).hexdigest(), errors=[], network=[], layout={})
controls = """#top #deskRail [data-take=record] [data-take=stop] #pfDecision #cueMonitor
    #mixRow .hwBalance #cueMeters #cueDeck0 #cueDeck1 #rack0 #rack1""".split()
controls += [f'#deck{i} .hw{key} button' for i in [0,1] for key in ['Play','Cue']]

with tempfile.TemporaryDirectory() as work, sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which("chromium"), args=['--mute-audio']) as browser:
    ctx = browser.new_context(offline=True, viewport=dict(width=1280,height=720))
    ctx.route(url, lambda route:route.fulfill(body=html,content_type='text/html'))
    ctx.on('request',lambda r:report['network'].append(r.url) if r.url.startswith('http') and r.url!=url else None)
    ctx.on('weberror',lambda e:report['errors'].append(str(e.error)))
    def load():
        global page, js, wait
        page = ctx.new_page()
        page.goto(url)
        page.set_default_timeout(10000)
        js, wait = page.evaluate, page.wait_for_function
        wait("()=>window.mleko?.desk && !mleko.take.read().busy && mleko.stage.last && mleko.take.read().safety.available!=null",timeout=60000)
    def desk(k):
        page.click(f'[data-desk-key="{k}"] button')
    def key(k):
        page.click(f'[data-take="{k}"] button')
    def trace(k):
        page.click(f'[data-trace-key="{k}"] button')
    def measure(name):
        dims = js("""selectors=>({width:innerWidth,height:innerHeight,
            scrollWidth:document.documentElement.scrollWidth,
            scrollHeight:document.documentElement.scrollHeight,
            outside:selectors.filter(s=>{
                const r=document.querySelector(s)?.getBoundingClientRect();
                return !r?.width||!r.height||r.left<0||r.right>innerWidth+1||r.top<0||r.bottom>innerHeight+1;
            })})""",controls if page.viewport_size['width']>=1280 else [])
        report['layout'][name] = dims
        assert not dims['outside'] and dims['scrollWidth']<=dims['width'], dims
    load()
    for w,h in [(1920,1080),(390,844),(1440,900),(1280,720)]:
        page.set_viewport_size(dict(width=w,height=h))
        page.wait_for_timeout(330)
        measure(f'{w}x{h}')
        if w in [1440,1280]:
            page.screenshot(path=evidence/('perform-desk.png' if w==1440 else 'perform-720.png'))
    print('Layout passed')
    desk('setup')
    assert page.is_visible('#safeRack')
    desk('setup')
    desk('compose')
    assert page.is_visible('#traceRack')
    js("scrollTo(0,document.documentElement.scrollHeight)")
    assert page.locator('#deskRail').bounding_box()['y'] < 90
    desk('perform')
    assert not page.is_visible('#traceRack')
    with page.expect_popup() as popup:
        desk('audience')
    out = popup.value
    wait('mleko.desk.audience.read().frames>0',timeout=15000)
    assert out.evaluate("""()=>{const c=document.body.firstElementChild;
        return document.body.children.length===1 && c.tagName==='CANVAS' && c.width===1920 && c.height===1080}""")
    js('mleko.transport.play()')
    wait('mleko.transport.decision().canHold && mleko.desk.audience.read().frames>3')
    report['handoff'] = [js('mleko.transport.decision()')]
    desk('hold')
    wait("mleko.transport.decision().mode==='hold'")
    report['handoff'].append(js('mleko.transport.decision()'))
    desk('manual')
    wait("mleko.transport.decision().mode==='manual'")
    def fader(value):
        js("""v=>{const el=document.querySelector('#mix');el.value=v;
            el.dispatchEvent(new Event('input',{bubbles:true}))}""",value)
        wait(f"Math.abs(mleko.snapshot().mix-{value}/1000)<.005")
        wait("document.getElementById('auto').getAttribute('aria-pressed')==='false'")
    fader(215)
    report['handoff'].append(js('mleko.transport.decision()'))
    desk('return')
    wait("mleko.transport.decision().mode==='auto'")
    fader(721)
    desk('return')
    wait("document.getElementById('auto').getAttribute('aria-pressed')==='true'")
    report['handoff'].append(js('mleko.transport.decision()'))
    page.wait_for_timeout(380)
    page.screenshot(path=evidence/'perform-performance.png')
    picture = out.evaluate("document.querySelector('canvas').toDataURL().split(',')[1]")
    (evidence/'perform-audience.png').write_bytes(base64.b64decode(picture,validate=True))
    desk('motion')
    wait('mleko.desk.audience.read().last.reduced && !mleko.stage.last.visual.reduced && !mleko.take.read().safety.still')
    n = js('mleko.desk.audience.read().frames')
    page.wait_for_timeout(320)
    assert js('mleko.desk.audience.read().frames') == n
    desk('motion')
    page.click('#motion')
    wait('!mleko.desk.audience.read().last.reduced && mleko.stage.last.visual.reduced')
    report['audience'] = dict(frames=js('mleko.desk.audience.read().frames'),independentStill=True)
    page.click('#motion')
    desk('audience')
    wait('!mleko.desk.audience.read().open')
    assert out.is_closed()
    desk('compose')
    for command in ['return','replay']:
        desk('manual')
        fader(419)
        trace(command)
        wait("mleko.transport.decision().mode==='auto'")
        assert js("document.getElementById('auto').getAttribute('aria-pressed')==='true'")
    desk('perform')
    js('mleko.transport.pause()')
    print('Handoff and audience passed', report['audience'])
    page.click('#pfVideo')
    assert not js('mleko.take.read().film.enabled')
    desk('bar')
    desk('arm')
    wait('mleko.take.read().armed || mleko.take.read().error')
    key('record')
    wait('mleko.take.read().waiting')
    page.click('#edit')
    page.click('[data-desk-key="stop"] button')
    page.click('#ce-close')
    wait('!mleko.take.read().busy && !mleko.take.read().armed && !mleko.take.read().waiting')
    assert not js('mleko.take.read().hasTake')
    desk('bar')
    js("mleko.transport.seek(0,0)")
    js("mleko.performance.act('length',0,2);mleko.performance.act('loop',0)")
    assert js("mleko.performance.read().decks[0].loop")
    desk('arm')
    wait('mleko.take.read().armed || mleko.take.read().error')
    key('record')
    wait("mleko.take.read().status==='recording'")
    js('mleko.transport.play(0)')
    wait('mleko.take.read().seconds>7')
    measure('recording')
    key('stop')
    wait("mleko.take.read().status==='ready' && !mleko.take.read().busy",timeout=45000)
    js('mleko.transport.pause()')
    desk('compose')
    passes = report['passes'] = js("mleko.trace.passes.list()")
    print('Recorded passes',len(passes))
    assert len(passes)>=3,passes
    def samples():
        return js("""()=>mleko.trace.passes.list().slice(0,3).map(p=>{
            const v=mleko.take.sample(p.start);
            return [v.values['ring.morph'],mleko.take.cinema.shot(v).params['ring.morph']]})""")
    before = report['before'] = samples()
    page.select_option('#trPass','1')
    page.select_option('#trPassLane','ring.morph')
    page.fill('#trPassFrame',str(passes[1]['start']))
    page.fill('#trPassLevel','91')
    trace('passApply')
    after = report['after'] = samples()
    assert after[0]==before[0] and after[2]==before[2] and before[1]!=after[1],(before,after)
    assert all(abs(n-.91)<.00001 for n in after[1]),after
    trace('passUndo')
    assert samples()==before
    page.fill('#trPassLevel','91')
    trace('passApply')
    assert samples()==after
    page.set_viewport_size(dict(width=1440,height=900))
    js("scrollBy(0,document.querySelector('#traceRack').getBoundingClientRect().top-135)")
    wait("!document.getElementById('notice').textContent")
    page.wait_for_timeout(330)
    page.screenshot(path=evidence/'perform-compose.png')
    trace('passCue')
    assert js('mleko.take.read().playFrame')==passes[1]['start']
    with page.expect_download(timeout=60000) as saving:
        js("mleko.take.act('export')")
    session = Path(work)/saving.value.suggested_filename
    saving.value.save_as(session)
    report['sessionBytes'] = session.stat().st_size
    page.close()
    load()
    page.locator('input[accept*="mleko-session"]').first.set_input_files(session)
    if page.is_visible('#takeConfirm'):
        key('confirm')
    wait("mleko.take.read().hasTake || mleko.take.read().error",timeout=45000)
    wait("!mleko.take.read().busy")
    report['reopened'] = samples()
    assert report['reopened']==after
    with page.expect_popup() as second:
        desk('audience')
    wait("mleko.desk.audience.read().frames>0",timeout=15000)
    js('n=>mleko.take.seek(n)',passes[1]['start'])
    key('play')
    wait("mleko.take.read().playing && Math.abs(mleko.desk.audience.read().last.params['ring.morph']-.91)<.0001")
    report['audience']['editedReplay'] = True
    second.value.close()
    wait('!mleko.desk.audience.read().open')
    assert js("mleko.take.read().playing")
    key('stop')
    assert not report['errors'] and not report['network'],report
    (evidence/'perform.json').write_text(json.dumps(report,indent=2)+'\n')
    print('Pass correction, undo, cue and portable reopen verified', after)
