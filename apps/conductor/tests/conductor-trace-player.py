"""Record real UDP and simulated MIDI movements into the packaged Trace player."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import socket
from playwright.sync_api import sync_playwright, expect
from conductor_midi import emulate
from conductor_osc import bridge, bundle, message

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--longplay', action='store_true')
longplay = parser.parse_args().longplay
name = 'Longplay' if longplay else 'Trace'
prefix = 'Conductor'+name
root = Path(__file__).resolve().parents[1]
html = (root / f'dist/Carbon-{name}.html').read_bytes()
source = (root / f'{name}.mleko').read_text()
out = root / 'evidence'
out.mkdir(exist_ok=True)
report = dict(playerSHA256=hashlib.sha256(html).hexdigest(),
              simulatedMidi=True, loopbackUDP=True, requests=[], errors=[], widths=[])

with bridge(trace=True, longplay=longplay) as url, sync_playwright() as pw, pw.chromium.launch(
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
        p.screenshot(path=out / (prefix + name + '.png'), full_page=True)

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
    initial = 529 if longplay else 16
    assert js('mleko.plan.gestures.length') == initial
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
    if longplay:
        p.select_option('#trZoom', '16')
        wait('mleko.trace.read().span===16')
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
    assert js('mleko.plan.gestures.length') == initial+1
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
    if longplay:
        # Simulate a burst queued by the browser. The timestamps, as well as
        # the values on the wire, must survive the 16 ms monitor coalescer.
        wait('mleko.trace.read().beat>1.3')
        report['burst'] = js("""()=>{
          const before=mleko.trace.read().count,stamp=performance.now()-410;
          // The demo pace changes within this burst. Capture its expected
          // source beats before dispatch, independent of the recorder.
          window.burstBeats=Array.from({length:4096},(_,i)=>mleko.transport.gesturePosition(stamp+i*.1));
          for(let i=0;i<4096;i++)sendMidi([176,18,(i*19+3)%128],stamp+i*.1);
          for(let i=0;i<64;i++){
            sendMidi([176,16,30+(i*11)%67],stamp+i*5);
            sendMidi([176,22,10+(i*13)%100],stamp+i*5);
          }
          return {movements:mleko.trace.read().count-before,spacingMs:.1};
        }""")
        assert report['burst']['movements'] == 4224, report['burst']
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
    assert kept != source and 'gesture(mix.volume, 0beat, 0.5039370078740157, linear)' in kept
    assert 'gesture(dusk.drums, 0beat, 0.875, ' in kept
    if longplay:
        report['burst'].update(js("""()=>{
          const lane=name=>mleko.plan.gestures.filter(p=>p.target===name).sort((a,b)=>a.beat-b.beat);
          const scatter=lane('ring.scatter'),mix=lane('mix.position'),sub=lane('dawn.sub');
          const grid=mleko.deck(0).grid;
          let worstMs=0,minGapMs=Infinity,maxGapMs=0;
          for(let i=0;i<4096;i++){
            const p=scatter[i+1];
            if(p.value!==(i*19+3)%128/127)throw Error('Missing CC '+i);
            if(p.beat!==burstBeats[i])throw Error('Incorrect saved beat at '+i);
            worstMs=Math.max(worstMs,1000*Math.abs(grid.secondsAt(p.beat)-grid.secondsAt(burstBeats[i])));
            if(i){
              const gap=1000*(grid.secondsAt(p.beat)-grid.secondsAt(scatter[i].beat));
              minGapMs=Math.min(minGapMs,gap);maxGapMs=Math.max(maxGapMs,gap);
            }
          }
          for(let i=0;i<64;i++){
            if(mix[i+1].value!==(30+(i*11)%67)/127||sub[i+1].value!==(10+(i*13)%100)/127)
              throw Error('Missing audio CC '+i);
          }
          return {worstMs,minGapMs,maxGapMs,exactValues:4096+128};
        }"""))
        assert report['burst']['worstMs'] == 0, report['burst']
        assert .097 < report['burst']['minGapMs'] <= report['burst']['maxGapMs'] < .105
    assert 'gesture(ring.morph, 0beat, 0.125, ' in kept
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
    # Select only the edited value and curve, keeping every other byte.
    first = 'gesture(ring.morph, 0beat, 0.125, '
    a = kept.index(first) + len(first) - len('0.125, ')
    b = kept.index(')',a)
    exact = kept[:a] + '0.3125, hold' + kept[b:]
    field=p.locator('#ce-code')
    expect(field).to_be_editable()
    assert field.is_visible(), report['errors']
    field.evaluate('(input,range)=>{input.focus();input.setSelectionRange(...range)}',[a,b])
    p.keyboard.insert_text('0.3125, hold')
    assert field.input_value() == exact
    expect(p.locator('#ce-apply')).to_be_enabled()
    with p.expect_download() as dl:
        p.click('#ce-save')
    assert dl.value.path().read_bytes() == exact.encode()
    (out / (prefix+'Recorded.mleko')).write_bytes(dl.value.path().read_bytes())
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
    assert js('mleko.snapshot().mix') == 64/127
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
    if longplay:
        p.select_option('#trLane','ring.scatter')
        p.select_option('#trZoom','0.125')
        key('follow')
        wait('mleko.trace.read().follow && mleko.trace.read().span===.125')
        js('mleko.transport.seek(0,mleko.deck(0).grid.secondsAt(8.05))')
        wait('Math.abs(mleko.trace.read().from-8)<.001')
        key('follow')
        number('From', 0.25)
        wait('mleko.trace.read().from===.25')
        p.select_option('#trZoom','0')
        wait('mleko.trace.read().span===64')
        report['zoomFollow'] = True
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
            p.locator('#traceRack').screenshot(path=out / (prefix+'Phone.png'))
    print('Layouts',len(report['widths']))
    assert not report['errors'] and not report['requests'], report
(out / f'conductor-{name.lower()}-player.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
