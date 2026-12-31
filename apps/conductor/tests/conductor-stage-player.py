"""Exercise the actual Stage build using browser hardware, text, sessions and audio."""
from pathlib import Path
import base64
import hashlib
import json
import shutil
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
out=root/'evidence'
html=(root/'dist/Carbon-Stage.html').read_bytes()
source=(root/'Stage.mleko').read_text()
fixture='https://conductor.test/stage'
report=dict(playerSHA256=hashlib.sha256(html).hexdigest(),requests=[],errors=[],widths=[])
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    report['chromium']=browser.version
    def new_page():
        p=browser.new_page(offline=True,viewport=dict(width=1512,height=1190),has_touch=True)
        p.route(fixture,lambda r:r.fulfill(body=html,content_type='text/html; charset=utf-8'))
        p.on('pageerror',lambda e:report['errors'].append(str(e.stack or e)))
        p.on('request',lambda r:report['requests'].append(r.url[:80]) if r.url.startswith('http') and r.url!=fixture else None)
        p.goto(fixture)
        p.wait_for_function("()=>window.mleko?.stage?.last && !mleko.take.read().busy && mleko.take.read().storage && document.querySelector('#stageMonitor')",timeout=60000)
        p.set_default_timeout(10000)
        return p
    page=new_page()
    js,wait=page.evaluate,page.wait_for_function
    def button(key):return page.locator(f'[data-stage-key="{key}"] button')
    def jack(kind,name):return page.locator(f'[data-stage-{kind}="{name}"] [data-port]')
    def shot(name):
        page.mouse.move(2,2)
        page.screenshot(path=out/('ConductorStage'+name+'.png'),full_page=name in ('Live','Phone'))
    def input_value():return page.input_value('#ce-code')
    def check_signal(kind):
        wait("name=>mleko.stage.last.values['gesture.'+name]>0",arg=kind)
        wait("name=>mleko.stage.last.values['gesture.'+name]===0",arg=kind)
    def apply():
        page.click('#ce-apply')
        wait("!studio.open && carbon.parentElement.id==='stage' && !mleko.stage.last.preview")
    def act(name):assert js("n=>mleko.take.act(n)",name),js('mleko.take.read()')

    assert js('mleko.source')==source
    info=report['modules']=js('mleko.stage.info')
    assert info['imports']==['Ice.mleko','Taffeta.mleko','Midway.mleko']
    assert info['threads']==92 and info['lines']==64
    assert js('mleko.plan.projections.length')==9
    assert js("mleko.transport.play()")
    wait('mleko.stage.last.visual.beat>3 && mleko.performance.read().meter.momentary>-90')
    act('record')
    wait("mleko.take.read().status==='recording'")
    def snapshot(tag):print(tag,js('[mleko.transport.stats.launches,mleko.transport.stats.misses,mleko.transport.state(0).time,mleko.transport.stats.minLeadMs]'),flush=True)
    snapshot('Play')
    wait('mleko.take.read().seconds>=1.4')
    shot('Live')
    js("mix.value=684;mix.dispatchEvent(new Event('input'))")
    check_signal('fader')
    start=js('mleko.transport.stats.launches')
    snapshot('Patch')
    button('patch').click()
    wait("mleko.stage.last.preview && carbon.parentElement.id==='stageMonitor'")
    shot('Patch')
    print('Hardware monitor and recorder ready',flush=True)
    # Reject a malformed input without losing the original plan.
    page.fill('#ce-code',source.replace('dawn.bass, depth: 0.92','dawn.unknown, depth: 0.92'))
    expect(page.locator('#ce-apply')).to_be_disabled()
    assert js('mleko.source')==source
    page.fill('#ce-code',source)
    expect(page.locator('#ce-apply')).to_be_enabled()
    jack('source','dawn.air').click()
    jack('target','silk.fold').click()
    assert 'project(silk.fold, by: dawn.air' in input_value()
    page.fill('#ce-stage-depth','0.37')
    page.locator('#ce-stage-depth').press('Tab')
    exact=source.replace('dawn.bass, depth: 0.92','dawn.air, depth: 0.37')
    assert input_value()==exact
    knob=page.locator('.spDial [role=slider]')
    knob.press('ArrowUp')
    assert input_value()!=exact
    page.click('#ce-undo')
    assert input_value()==exact
    button('unplug').click()
    assert 'project(silk.fold,' not in input_value()
    page.click('#ce-undo')
    assert input_value()==exact
    button('bank-4').tap()
    jack('source','gesture.loop').tap()
    jack('target','ring.ripple').tap()
    assert 'project(ring.ripple, by: gesture.loop' in input_value()
    button('bank-3').click()
    jack('source','handoff.bass').drag_to(jack('target','ring.abstract'))
    assert 'project(ring.abstract, by: handoff.bass' in input_value()
    # Typed source to knob, checked draft to live monitor, then export.
    exact=exact.replace('0.37)','0.46)')
    page.fill('#ce-code',exact)
    button('bank-0').click()
    jack('target','silk.fold').click()
    expect(page.locator('#ce-stage-depth')).to_have_value('0.46')
    wait("""()=>{const l=mleko.stage.last;
      return l.preview&&l.values['dawn.air']>0&&Math.abs(l.values['dawn.air']*.46-l.params['silk.fold'])<1e-8}""")
    assert js('mleko.source')==source
    with page.expect_download() as dl:page.click('#ce-save')
    assert dl.value.path().read_bytes()==exact.encode()
    snapshot('Before')
    apply()
    snapshot('After')
    assert js('mleko.source')==exact
    assert js('mix.value')=='684'
    end=js('mleko.transport.stats.launches')
    report['editingAudio']=stats=js('mleko.transport.stats')
    assert end==start and stats['misses']==stats['lateStarts']==0,(start,end,stats)
    act('stop')
    wait('mleko.take.read().hasTake')
    frames=report['recordedFrames']=js('mleko.take.read().frames')
    assert frames>40000
    report.update(noAudioRestart=True,manualFaderRetained=True,exactScoreExport=True)
    print('Patch and text round trip without audio restart',flush=True)

    js('mleko.transport.pause()')
    button('patch').click()
    page.fill('#ce-code',source)
    audition=page.locator('[data-rehearsal=audition] button')
    audition.click()
    wait("mleko.stage.last.audition && mleko.stage.last.values['dawn.bass']>0")
    assert js('mleko.source')==exact
    audition.click()
    wait('!mleko.stage.last.audition')
    page.keyboard.press('Escape')
    wait("!studio.open && carbon.parentElement.id==='stage'")
    assert js('mleko.source')==exact and not js('mleko.transport.state(0).playing')
    report['auditionIsolated']=True
    assert js('mleko.transport.play(1)')
    wait('mleko.stage.last.visual.leader===1 && mleko.stage.last.values["dusk.energy"]>0')
    assert js('mleko.stage.last.values["dawn.energy"]')==0
    js('mleko.transport.pause()')
    report['soloFollowsDeckB']=True
    page.locator('#deck0 .hwJog [role=spinbutton]').press('ArrowRight')
    check_signal('jog')
    js('mleko.transport.seek(0,mleko.deck(0).grid.secondsAt(4))')
    page.click('#deck0 [data-cue=loop] button')
    check_signal('loop')
    page.click('#deck0 [data-cue=loop] button')
    page.click('#deck0 [data-cue=pad-1] button')
    check_signal('cue')
    report['gestures']=['fader','jog','loop','cue']
    page.click('#motion')
    wait('mleko.stage.last.visual.reduced')
    def pixels():return hashlib.sha256(page.locator('#carbon').screenshot()).hexdigest()
    original=pixels()
    page.wait_for_timeout(570)
    assert original==pixels()
    report['reducedStatic']=True
    page.click('#motion')
    wait('!mleko.stage.last.visual.reduced')
    button('expand').click()
    wait("mleko.stage.expanded && carbon.parentElement.id==='projector' && carbon.clientWidth===innerWidth")
    page.keyboard.press('f')
    wait("!mleko.stage.expanded && carbon.parentElement.id==='stage'")
    report['expandedReturned']=True
    js('mleko.transport.pause()')
    act('save')
    wait('mleko.take.read().slot')
    saved=js('mleko.source')
    with page.expect_download() as dl:act('export')
    session=dl.value.path().read_bytes()
    page.reload()
    wait("()=>window.mleko?.take && mleko.take.read().slot && !mleko.take.read().busy",timeout=60000)
    act('restore')
    assert js('mleko.source')==saved and js('mleko.take.read().frames')==frames
    assert not js('mleko.transport.state(0).playing')
    page.close()
    page=new_page()
    js,wait=page.evaluate,page.wait_for_function
    assert not js('mleko.take.read().slot')
    assert js("""s=>mleko.take.act('open', new File([Uint8Array.from(atob(s),c=>c.charCodeAt(0))],'Stage.mleko-session'))""",base64.b64encode(session).decode())
    assert js('mleko.source')==saved and js('mleko.take.read().frames')==frames
    assert js('mleko.plan.projections[0].depth')==.46
    assert not js('mleko.transport.state(0).playing')
    report.update(deviceRestored=True,portableRestored=True,sessionBytes=len(session))
    print('Gestures, audition, session and take checks passed',flush=True)
    for width in (1512,1300,1190,1080,1024,940,836,835,700,540,390,360,320):
        page.set_viewport_size(dict(width=width,height=940))
        page.wait_for_timeout(80)
        if width==390:shot('Phone')
        assert js('document.documentElement.scrollWidth<=innerWidth+1'),width
        button('patch').click()
        wait("studio.open && studio.dataset.panel==='stage' && carbon.parentElement.id==='stageMonitor'")
        page.wait_for_timeout(80)
        layout=js("""()=>{const el=document.querySelector('#ce-stage');
          return {width:innerWidth,monitor:stageMonitor.clientWidth,
            overflow:Math.max(el.scrollWidth-el.clientWidth,studio.scrollWidth-studio.clientWidth),
            jacks:el.querySelectorAll('[data-stage-target]').length}}""")
        if width==390:shot('PhonePatch')
        assert layout['overflow']<=1 and layout['monitor']>120 and layout['jacks']==11,layout
        report['widths'].append(layout)
        page.keyboard.press('Escape')
        wait("!studio.open && carbon.parentElement.id==='stage'")
    assert not report['errors'] and not report['requests'],report
    (out/'conductor-stage-player.json').write_text(json.dumps(report,indent=2)+'\n')
    print('Layouts',len(report['widths']))
