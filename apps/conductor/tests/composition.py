"""Play the packaged score offline and compare Blood's mix with the rendered scene."""
from pathlib import Path
import json
import shutil
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
evidence.mkdir(exist_ok=True)
errors, requests = [], []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
) as browser:
    p = browser.new_page(offline=True, viewport=dict(width=1360, height=920), reduced_motion='no-preference')
    p.set_default_timeout(30000)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
    p.on('request', lambda r: requests.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    p.set_content((root / 'dist/Mleko.html').read_text())
    loaded = "() => window.mleko?.points?.length===9 && !!mleko.modulation"
    p.wait_for_function(loaded)
    s = p.frame_locator('#stage').locator
    w = p.frame_locator('#weave').locator
    expect(s('#title')).to_have_text('Moiré')
    for layer in ['#membrane', '#theatre', '#milkGPU', '#usePearls']:
        expect(s(layer)).to_be_visible()
    expect(s('#usePearls')).to_have_attribute('aria-pressed', 'true')
    expect(s('.point')).to_have_count(9)
    p.evaluate("window.original = mleko.engine.wasm; void 0")
    points, routes, seconds = p.evaluate('[mleko.points,mleko.engine.current.routes,mleko.track.frames/mleko.track.sr]')
    assert [pt['kind'] for pt in points[:3]] == ['transient', 'widen', 'narrow']
    def grab(name):
        p.screenshot(path=evidence / (name + '.png'))
    def seek(k):
        t = 0 if k == 0 else points[k-1]['time'] + 0.13
        # The previous frame may already show this key after switching views.
        # Require a fresh render before reading the release envelope.
        s('#seek').evaluate("""(e,n) => {
            parent.previousFrame = parent.mleko.modulation;
            e.value=n; e.dispatchEvent(new Event('input',{bubbles:true}));
        }""", round(t*1000/seconds))
        p.wait_for_function("k=>mleko.modulation!==previousFrame && mleko.modulation?.key===k", arg=k)
        frame = p.evaluate("mleko.modulation")
        assert s('#membrane').evaluate("""e => {
            const d=e.getContext('2d').getImageData(0,0,e.width,e.height).data;
            return d.some((x,i)=>i%4===3 && x>0)
        }""")
        return frame

    first = p.evaluate("mleko.modulation")
    grab('Moire')
    attack = seek(1)
    assert attack['ripple'] > .9 and attack['scatter'] > .75, attack
    expect(s('#milkGPU')).to_have_attribute('data-flight', str(attack['scatter']))
    grab('Moire-Scatter')
    wide = seek(2)
    assert wide['morph'] > .6 and wide['scatter'] == 0, wide
    expect(s('#formation')).to_contain_text('Spindle → Corona')
    grab('Moire-Widen')
    narrow = seek(3)
    assert narrow['twist'] < 0 and narrow['abstract'] > .65, narrow
    beat = seek(6)
    assert .5 < beat['scatter'] < .6, beat
    assert attack == seek(1)
    assert first == seek(0)
    # Observe the actual scheduled one-shot and its corresponding manual envelope.
    s('#play').evaluate("""e => {
        const original=AudioBufferSourceNode.prototype.start;
        window.scheduled=[];
        AudioBufferSourceNode.prototype.start=function(...args){
            window.scheduled.push(args);return original.apply(this,args)
        }
        e.focus()
    }""")
    p.evaluate("""() => {
        const evalFrame=mleko.engine.modulate;window.played=[];
        mleko.engine.modulate=(...args)=>{
            const m=evalFrame(...args);
            if(args[3] && m.key) window.played.push(m);
            return m
        }
    }""")
    p.keyboard.press('4')
    p.wait_for_function("()=>played.some(m=>m.key===4 && m.scatter>0 && m.ripple>0)")
    scheduled = s('#play').evaluate("()=>window.scheduled")
    assert any(len(x)==3 and abs(x[1]-points[3]['start'])<.00003 and x[2]==2 for x in scheduled), scheduled
    p.wait_for_function("()=>mleko.modulation.key===0")
    s('.point').nth(7).click()
    p.wait_for_function("()=>played.some(m=>m.key===8 && m.scatter>0)")
    s('#useDots').click()
    expect(s('#useDots')).to_have_attribute('aria-pressed','true')
    s('#usePearls').click()
    # Playing crosses the attack under the Web Audio clock with a visible response.
    s('#play').click()
    expect(s('#play')).to_have_attribute('aria-pressed','true')
    p.wait_for_function("()=>mleko.modulation?.key===1 && mleko.modulation?.scatter>0")
    s('#play').click()
    expect(s('#play')).to_have_attribute('aria-pressed','false')
    s('#motion').click()
    quiet = seek(1)
    assert quiet['scatter']==quiet['ripple']==quiet['bend']==0 and quiet['milk']=={}, quiet
    s('#motion').click()
    p.wait_for_function("()=>mleko.modulation?.scatter>0")
    # Test the Stage import path and author a new position on the shared recording.
    s('#audioFile').set_input_files(dict(name='Local.mp3', mimeType='audio/mpeg', buffer=(root/'assets/loop.mp3').read_bytes()))
    expect(s('#track')).to_have_text('Local')
    p.wait_for_function(loaded)
    p.locator('[data-view=weave]').click()
    expect(w('#title')).to_have_text('Moiré')
    expect(w('#name')).to_have_text('Local')
    expect(w('.pin')).to_have_count(9)
    expect(w("#status")).to_be_empty(timeout=9000)
    grab('Moire-Weave')
    w('#timeline').press('Home')
    w('#timeline').press('ArrowRight')
    p.wait_for_function("()=>mleko.source.includes('place(pearls,')")
    position = p.evaluate("mleko.engine.current.weave.positions.findIndex(x=>x>=0 && x!=null)")
    assert position>=0
    p.locator('[data-view=stage]').click()
    p.wait_for_function(loaded)
    points = p.evaluate('mleko.points')
    pin = points[position]
    assert pin['kind']=='manual' and pin['time']==1/48000, pin
    pinnedFrame = seek(1)
    assert pinnedFrame['scatter'] > .75, (pinnedFrame,points)
    # Change just one binding, with the same recording and pin.
    changed = p.evaluate("""() => {
        const code = mleko.source.replace('strike * 0.85','strike * 0.23');
        return mleko.apply(code).ok && code===mleko.source
    }""")
    assert changed
    p.wait_for_function(loaded)
    softer = seek(1)
    assert .20<softer['scatter']<.23, softer
    assert abs(softer['scatter'] / pinnedFrame['scatter'] - .23 / .85) < 1e-8
    expect(s('#milkGPU')).to_have_attribute('data-flight', str(softer['scatter']))
    # A linked score can use the analysis without a Fabric or conductor.
    p.locator('#file').set_input_files(root/'examples/Thread.mleko')
    expect(s('#title')).to_have_text('Thread')
    p.wait_for_function(loaded)
    expect(s('#usePearls')).to_be_visible()
    expect(p.locator('#view')).to_be_hidden()
    expect(s('#membrane')).to_be_hidden()
    points = p.evaluate('mleko.points')
    s('#seek').evaluate("""(e,n) => {
        e.value=n; e.dispatchEvent(new Event('input',{bubbles:true}));
    }""", round((points[0]['time'] + 0.13)*1000/seconds))
    p.wait_for_function("()=>mleko.modulation?.key===1 && mleko.modulation?.ripple>.85")
    grab('Thread')
    assert p.evaluate("mleko.engine.wasm===original")
    assert not errors and not requests, (errors, requests)
    print(json.dumps(dict(browser=browser.version, points=len(points), operations=routes['operations'],
        targets=len(routes['targets']), manual=True, pin=pin, thread=True, playback=True, reducedMotion=True, pinnedScatter=pinnedFrame['scatter'], editedScatter=softer['scatter'], muted=True, network=requests, errors=errors,
        start=first, transient=attack, widen=wide, narrow=narrow, beat=beat), indent=2))
