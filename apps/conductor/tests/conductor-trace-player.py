"""Record real UDP and simulated MIDI movements into the packaged Trace player."""
import hashlib
import json
from pathlib import Path
import shutil
import socket
from playwright.sync_api import sync_playwright, expect
from conductor_midi import emulate
from conductor_osc import bridge, bundle, message

root = Path(__file__).resolve().parents[1]
html = (root / 'dist/Carbon-Trace.html').read_bytes()
source = (root / 'Trace.mleko').read_text()
out = root / 'evidence'
out.mkdir(exist_ok=True)
report = dict(playerSHA256=hashlib.sha256(html).hexdigest(),
              simulatedMidi=True, loopbackUDP=True, requests=[], errors=[], widths=[])

with bridge(trace=True) as url, sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser, socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sender:
    report['chromium'] = browser.version
    p = browser.new_page(viewport=dict(width=1512, height=1430), service_workers='block')
    p.add_init_script(emulate)
    js, wait = p.evaluate, p.wait_for_function
    p.set_default_timeout(12000)

    def local(route):
        path = route.request.url
        if path in [url, url + 'osc'] or path.startswith(('blob:', 'data:')):
            route.continue_()
        else:
            report['requests'].append(path[:100])
            route.abort()

    def ready():
        wait("""()=>window.mleko?.trace && mleko.stage.last && !mleko.busy &&
            [0,1].every(i=>mleko.deck(i)?.separated) && mleko.take.read().storage""", timeout=60000)

    def key(name):
        p.click(f'[data-trace-key="{name}"] button')

    def io(name):
        p.click(f'[data-port-key="{name}"] button')

    def dial(value):
        js("v=>{traceTouch.value=v;traceTouch.dispatchEvent(new Event('input'))}", value)

    def shot(name):
        p.mouse.move(1, 1)
        p.wait_for_timeout(100)
        p.screenshot(path=out / ('ConductorTrace' + name + '.png'), full_page=True)

    def number(field, value):
        p.fill('#tr' + field, str(value))
        p.locator('#tr' + field).press('Tab')

    def osc(*items):
        data = bundle(*(message('/port/' + name, value) for name, value in items))
        assert sender.sendto(data, ('127.0.0.1', port)) == len(data)

    p.route('**/*', local)
    p.on('pageerror', lambda e: report['errors'].append(str(e.stack or e)))
    p.on('console', lambda m: report['errors'].append(m.text[:180]) if m.type == 'error' else None)
    p.goto(url)
    ready()
    assert js('mleko.source') == source
    assert js('permissionsRequested') == []
    assert js('mleko.plan.gestures.length') == 16
    assert js('trLane.options.length') == 21
    key('replay')
    wait('mleko.trace.read().beat>2')
    wait("mleko.stage.last.params['ring.morph']>0.5")
    shot('Live')
    js('mleko.transport.pause()')
    wait('!mleko.transport.state(0).playing')
    baseline = js("mleko.stage.last.params['ring.morph']")
    key('read')
    wait("Object.keys(mleko.snapshot().gestures.values).length===0")
    key('read')
    wait("mleko.trace.read().reading")
    assert js('mleko.trace.read().selected.beat') == 4
    number('Level', 63.5)
    assert 'gesture(ring.morph, 4beat, 0.635, smooth)' in js('mleko.source')
    number('Beat', 8)
    assert js('mleko.trace.read().selected.beat') == 4
    assert js("document.querySelector('#trMessage.warn')!==null")
    p.select_option('#trCurve', 'hold')
    assert 'gesture(ring.morph, 4beat, 0.635, hold)' in js('mleko.source')
    key('undo')
    key('undo')
    assert js('mleko.source') == source
    key('redo')
    key('undo')
    # Both pointer dragging and keyboard selection change the same keyed row.
    p.select_option('#trSnap', '0.25')
    rect = p.locator('#trGraph').bounding_box()
    x = lambda beat: rect['x'] + 12 + beat / 16 * (rect['width'] - 24)
    y = lambda v: rect['y'] + rect['height'] - 12 - v * (rect['height'] - 38)
    p.mouse.move(x(4), y(.86))
    p.mouse.down()
    p.mouse.move(x(5.04), y(.6), steps=6)
    p.mouse.up()
    assert js('mleko.trace.read().selected.beat') == 5
    p.locator('#trGraph').press('ArrowUp')
    assert abs(js('mleko.trace.read().selected.value') - .61) < .02
    key('undo')
    key('undo')
    p.mouse.click(x(2), y(.4))
    assert js('mleko.plan.gestures.length') == 17
    key('delete')
    assert js('mleko.source') == source
    key('fold')
    assert js('trSurface.hidden')
    key('fold')
    report['graph'] = dict(drag=True, snap=True, keyboard=True, undo=True, collisionGuard=True)
    print('Graph, precision fields and live replay passed', baseline)
    p.select_option('#trSnap', '0')
    # A pass never mutates the applied score until Keep.
    key('write')
    # Exercise the actual Effect Knobs dial with a pointer before setting
    # a deterministic value to check against the live canvas.
    d = p.locator('#traceRack .hwKnob').bounding_box()
    p.mouse.move(d['x'] + d['width']/2, d['y'] + d['height']/2)
    p.mouse.down()
    p.mouse.move(d['x'] + d['width']/2, d['y'] - 25, steps=5)
    p.mouse.up()
    wait('mleko.trace.read().count===1')
    report['effectKnob'] = True
    dial(177)
    wait("mleko.stage.last.params['ring.morph']===.177")
    assert js('mleko.trace.read().count') == 1
    key('return')
    assert js('mleko.source') == source and js('mleko.trace.read().overrides') == {}
    js('mleko.transport.restartPair()')
    wait('mleko.trace.read().beat===0')
    io('open')
    io('midi')
    io('pickup')
    io('osc')
    wait("mleko.port.read().io.ready && mleko.port.read().io.selected==='virtual-pad'")
    port = js('mleko.port.read().io.port')
    p.keyboard.press('Escape')
    wait('!portPanel.open')
    key('write')
    # Paused input creates an explicit initial value. The master dial stays
    # at its safe monitor level when CC 17 writes a multiplicative trim.
    js("()=>{for(const n of [16,17,18,22])sendMidi([176,n,64])}")
    osc(('morph', .125), ('b/drums', .875))
    wait('mleko.trace.read().count===6')
    assert js('mleko.transport.volume') == .72
    key('replay')  # While armed this key plays or pauses without committing.
    wait('mleko.trace.read().beat>0.45')
    launches = js('mleko.transport.stats.launches')
    for n in range(7):
        js("""i=>{for(const [cc,v] of [[16,20+i*14],[18,120-i*15],[22,13+i*11]])
           sendMidi([176,cc,v]);}""", n)
        osc(('morph', (n+1)/8), ('b/drums', (7-n)/8))
        p.wait_for_timeout(125)
    wait("mleko.trace.read().overrides['ring.morph']===.875")
    assert js('mleko.source') == source
    assert js('mleko.plan.stems[2].gain') == 1
    assert js('mleko.trace.read().count') > 18
    report['captured'] = js('mleko.trace.read()')
    assert js('trIndex.textContent') == '6 lanes'
    shot('Write')
    key('write')
    wait('!mleko.trace.read().writing')
    assert js('mleko.transport.stats.launches') == launches
    assert js('mleko.trace.read().overrides') == {}
    kept = js('mleko.source')
    assert kept != source and 'gesture(mix.volume, 0beat, 0.5039, linear)' in kept
    assert 'gesture(dusk.drums, 0beat, 0.875, linear)' in kept
    assert 'gesture(ring.morph, 0beat, 0.125, linear)' in kept
    assert js('mleko.plan.stems[2].gain') == 1
    report['pointsAfterKeep'] = js('mleko.plan.gestures.length')
    report['editingAudio'] = js('mleko.transport.stats')
    assert report['editingAudio']['misses'] == report['editingAudio']['lateStarts'] == 0
    js('mleko.transport.pause()')
    key('undo')
    assert js('mleko.source') == source
    key('redo')
    assert js('mleko.source') == kept
    print('Captured, kept and restored real UDP + simulated MIDI pass', report['pointsAfterKeep'])
    # Recovery and text export must be byte-exact. No controller is present
    # after reload, and the same pass still drives playback and projection.
    p.click('#edit')
    assert p.input_value('#ce-code') == kept
    exact = kept.replace('gesture(ring.morph, 0beat, 0.125, linear)',
                         'gesture(ring.morph, 0beat, 0.3125, hold)')
    p.fill('#ce-code', exact)
    expect(p.locator('#ce-apply')).to_be_enabled()
    with p.expect_download() as dl:
        p.click('#ce-save')
    assert dl.value.path().read_bytes() == exact.encode()
    (out / 'ConductorTraceRecorded.mleko').write_bytes(dl.value.path().read_bytes())
    p.click('#ce-apply')
    wait('!studio.open')
    assert js('mleko.source') == exact
    assert js("mleko.take.act('save')")
    wait('mleko.take.read().slot')
    p.reload()
    ready()
    wait('mleko.take.read().slot')
    assert js("mleko.take.act('restore')")
    assert js('mleko.source') == exact
    assert js('permissionsRequested') == [] and not js('mleko.port.read().io.ready')
    js('mleko.transport.restartPair()')
    wait("mleko.stage.last.params['ring.morph']===.3125")
    p.select_option('#trLane', 'ring.morph')
    assert js('[trBeat.value,trLevel.value,trCurve.value]') == ['0','31.25','hold']
    assert js('mleko.snapshot().mix') == .5039
    report['exportSHA256'] = hashlib.sha256(exact.encode()).hexdigest()
    report['restored'] = True
    key('replay')
    wait('mleko.trace.read().beat>.75')
    report['replay'] = js("""async()=>{
      let checks=0,worst=0,pixelFrames=new Set();
      for(let i=0;i<18;i++){
        await new Promise(requestAnimationFrame);
        const beat=mleko.stage.last.gestureBeat;
        const want=mleko.engine.carbon.gestureFrame(mleko.plan,beat);
        const got=mleko.stage.last.params;
        const now=mleko.snapshot();
        if(Math.abs(now.mix-now.gestures.values['mix.position'])>1e-6)throw Error('wrong fader');
        for(const target of ['ring.morph','ring.scatter']){
          if(want[target]===undefined)continue;
          worst=Math.max(worst,Math.abs(want[target]-got[target]));checks++;
        }
        pixelFrames.add(mleko.stage.draws);
      }
      return {checks,worst,frames:pixelFrames.size};
    }""")
    print('Replayed with both external sources off', report['replay'])
    assert report['replay']['checks']>=18 and report['replay']['frames']>3
    assert report['replay']['worst']<1e-8
    js('mleko.transport.pause()')
    # Seeking must re-evaluate the score, independent of previous playback.
    for beat in [11, 1, 7, 0, 3]:
        js('b=>mleko.transport.seek(0,mleko.deck(0).grid.secondsAt(b))', beat)
        wait('b=>Math.abs(mleko.trace.read().beat-b)<.001', arg=beat)
        assert js("""()=>{const v=mleko.snapshot().gestures.values;const p=mleko.stage.last.params;
          return ['ring.morph','ring.scatter'].every(t=>!(t in v)||Math.abs(v[t]-p[t])<1e-5)}""")
    report['seekChecks'] = 5
    for w in [1512,1280,1091,1090,1024,810,700,616,615,510,425,390,360,320]:
        p.set_viewport_size(dict(width=w, height=935))
        p.wait_for_timeout(95)
        layout = js("""()=>{
          const d=trDisplay.getBoundingClientRect();
          const keys=Array.from(traceRack.querySelectorAll('button')).filter(b=>b.clientWidth);
          return {width:innerWidth,over:traceRack.scrollWidth-traceRack.clientWidth,
            clipped:keys.filter(b=>b.scrollWidth>b.clientWidth+1).map(b=>b.innerText),
            obscured:keys.filter(b=>{const r=b.getBoundingClientRect();
              return r.x<d.right&&r.right>d.x&&r.y<d.bottom&&r.bottom>d.y}).length};
        }""")
        assert layout['over']<=1 and not layout['clipped'] and not layout['obscured'], layout
        report['widths'].append(layout)
        if w==390:
            p.locator('#traceRack').screenshot(path=out / 'ConductorTracePhone.png')
    print('Layouts',len(report['widths']))
    assert not report['errors'] and not report['requests'], report
(out / 'conductor-trace-player.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
