"""A draft sounds in a separate queue. Verify real PCM, exact return, pins,
one-take history, automation, cancellation and a live application."""
from pathlib import Path
import json,hashlib,shutil
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
html=(root/'dist/Carbon-Conductor.html').read_bytes()
report=dict(playerSHA256=hashlib.sha256(html).hexdigest(),errors=[],requests=[])
out=root/'evidence'
score=(root/'Conductor.mleko').read_text()
with sync_playwright() as w,w.chromium.launch(executable_path=shutil.which("chromium"),args=['--mute-audio']) as b:
    report['chromium']=b.version
    p=b.new_page(offline=True,viewport={'width':1512,'height':982},has_touch=True,reduced_motion='no-preference')
    p.on('pageerror',lambda e:report['errors'].append(str(e.stack or e)))
    p.on('request',lambda r:report['requests'].append(r.url[:80]))
    p.set_default_timeout(18000)
    js=p.evaluate
    # Read a non-routing tap on the guarded output. Do not rely on an
    # animation, play button or advancing timer as evidence of audible PCM.
    js("""()=>{
      const old=AudioNode.prototype.connect;
      AudioNode.prototype.connect=function(dest,...args){
        if(dest===this.context.destination&&this instanceof WaveShaperNode){
          window.meter=this.context.createAnalyser();
          old.call(this,meter);
        }
        return old.call(this,dest,...args);
      };
      window.peak=()=>{const a=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(a);return Math.max(...a.map(Math.abs))};
    }""")
    p.set_content(html.decode())
    wait=p.wait_for_function
    wait("()=>document.body.classList.contains('withHardware') && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)",timeout=65000)
    js('window.t=mleko.transport;window.applied=mleko.plan')
    def key(id):return p.locator(f'[data-rehearsal="{id}"] button')
    def tab(id):p.click(f'.ce-tabs [data-view={id}]')
    def capture(name):
        p.mouse.move(1,2)
        p.wait_for_timeout(140)
        p.screenshot(path=str(out/('Conductor'+name+'.png')))
    def idle():
        wait("()=>!mleko.audition && !t.state(0).playing && !t.state(1).playing")
        assert js("t.state(0).time===0&&t.state(1).time===0")
    def audition():
        key('audition').click()
        wait("()=>mleko.audition?.timeA>.18 && peak()>.001")
    code=p.locator('#ce-code')
    p.click('#edit')
    tab('patch')
    audition()
    report['draftPeak']=js('peak()')
    report['isolated']=js("mleko.plan===applied && mleko.engine.carbon.current===applied && t.state(0).time===0 && t.stats.rendered===0")
    assert report['isolated']
    stage=p.locator('#ce-monitor-art')
    expect(stage).to_be_visible()
    assert stage.evaluate("""el=>{const a=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
      return a.some((n,i)=>i%4===0 && n>165)}"""),report
    capture('Audition')
    p.click('.stageSwitch')
    expect(stage).to_be_hidden()
    p.click('.stageSwitch')
    # Mute all eight stems through source. A silent output must result.
    silent=score.replace('mute: false','mute: true')
    code.fill(silent)
    wait("()=>mleko.auditionPlan?.stems.every(d=>d.mute)")
    p.wait_for_timeout(650)
    report['silenced']=js('peak()')
    assert report['silenced']<.001 and js('mleko.source')==score,report
    p.click('#ce-undo')
    wait('()=>peak()>.001')
    tab('conduct')
    key('pin-0').click()
    wait('()=>mleko.auditionPlan?.conduct.rules.every(r=>r.sources[0]===0)')
    expect(code).to_have_value(score)
    capture('Decisions')
    key('keep').click()
    assert code.input_value()!=score and js('mleko.source')==score
    p.click('#ce-undo')
    expect(code).to_have_value(score)
    key('pin-2').click()
    key('clear').click()
    wait('()=>mleko.auditionPlan?.conduct.rules[0].sources[2]===4')
    report['listening']=js('mleko.audition.stats')
    key('audition').click()
    idle()
    tab('timeline')
    p.click('[data-studio-key=lane-pull] button')
    key('grid-1').click()
    key('record').tap()
    wait('()=>mleko.audition?.timeA>.45')
    knob=p.locator('[data-rehearsal=write] [role=slider]')
    for i in range(9):
        knob.press('ArrowUp')
        p.wait_for_timeout(130)
    key('record').click()
    wait('()=>mleko.auditionPlan?.keys.length>5')
    report['takeQueue']=js('mleko.audition.stats')
    assert report['takeQueue']['launches']==1
    assert report['listening']['launches']==1
    keys=js('mleko.auditionPlan.keys')
    report['recorded']=[k['beat'] for k in keys]
    assert all((2*x)%1==0 for x in report['recorded'])
    assert '# Pull and scatter' in code.input_value() and js('mleko.plan===applied')
    capture('Take')
    recorded=code.input_value()
    p.click('#ce-undo')
    expect(code).to_have_value(score)
    p.click('#ce-redo')
    expect(code).to_have_value(recorded)
    key('record').click()
    knob.press('ArrowDown')
    key('cancel').click()
    expect(code).to_have_value(recorded)
    code.fill(recorded.replace('cycle: 16beat','cycle: 0beat'))
    expect(key('audition')).to_be_disabled()
    idle()
    p.click('#ce-close')
    # Opening/closing a loaded editor must not leave a hidden monitor.
    p.click('[data-action=together] button')
    wait('()=>t.state(0).time>.25')
    p.click('#edit')
    audition()
    positions=js('[t.state(0).time,t.state(1).time]')
    p.wait_for_timeout(300)
    assert positions==js('[t.state(0).time,t.state(1).time]') and js('!t.state(0).playing')
    # Capture the first submitted row, before Playwright's own process
    # roundtrip. A fresh call to state() after yielding includes playback.
    js('''()=>{
      const play=t.play;
      t.play=(...args)=>{
        const done=play(...args);
        const row=t.rowAt(-1);
        window.returned=[row.timeA,row.timeB];
        t.play=play;
        return done;
      };
    }''')
    p.keyboard.press('Escape')
    wait("()=>!studio.open && !mleko.audition && t.state(0).playing && t.state(1).playing")
    resumed=js('returned')
    report.update(held=positions,resumed=resumed)
    assert all(abs(a-c)<.001 for a,c in zip(positions,resumed)),report
    p.click('[data-action=together] button')
    js('t.restartPair()')
    p.click('#edit')
    draft=score.replace('depth: 0.42','depth: 0.52')
    code.fill(draft)
    audition()
    p.click('#ce-apply')
    idle()
    assert js('mleko.source')==draft
    js('t.play(1)')
    wait('()=>t.state(1).time>.25')
    p.click('#edit')
    audition()
    key('audition').click()
    wait("()=>!mleko.audition && t.state(1).playing && !t.state(0).playing")
    p.click('#ce-close')
    js('t.pause()')
    report['soloRestored']=True
    assert not report['errors'] and not report['requests'] and not report['listening']['misses'],report
(out/'conductor-rehearsal.json').write_text(json.dumps(report,indent=2)+'\n')
print(report)
