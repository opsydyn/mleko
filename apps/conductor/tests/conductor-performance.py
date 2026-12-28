"""Mobile deck gestures and live corrections on the unmodified player."""
import hashlib
import json
import math
from pathlib import Path
import shutil
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
evidence.mkdir(exist_ok=True)
player=(root/'dist/Carbon-Conductor.html').read_bytes()
report=dict(playerSHA256=hashlib.sha256(player).hexdigest(),requests=[],errors=[],decks=[])
with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    report['chromium']=browser.version
    p=browser.new_page(offline=True,has_touch=True,is_mobile=True,
                       viewport=dict(width=390,height=844),reduced_motion='no-preference')
    p.set_default_timeout(20000)
    p.on('request',lambda r: report['requests'].append(r.url[:80]))
    p.on('pageerror',lambda e: report['errors'].append(str(e.stack or e)))
    p.set_content(player.decode())
    js,wait=p.evaluate,p.wait_for_function
    wait('''()=>window.mleko && document.body.classList.contains("withHardware") &&
           !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)''')
    js("window.t=mleko.transport")
    client=p.context.new_cdp_session(p)
    def swipe(control,offset):
        control.scroll_into_view_if_needed()
        box=control.bounding_box()
        assert control.evaluate('el=>getComputedStyle(el).touchAction')=='none'
        for n in range(9):
            dx,dy=offset(n/8,box)
            client.send("Input.dispatchTouchEvent",dict(type="touchMove" if n else "touchStart",
                touchPoints=[dict(x=box['x']+box['width']/2+dx,y=box['y']+box['height']/2+dy)]))
        client.send("Input.dispatchTouchEvent",dict(type='touchEnd',touchPoints=[]))
    for i in (0,1):
        get=lambda selector:p.locator(f'#deck{i} .hw'+selector)
        jog,pitch=get('Jog [role=spinbutton]'),get('Pitch [role=slider]')
        swipe(jog,lambda f,b:(.35*b['width']*math.sin(math.pi*f/2),-.35*b['width']*math.cos(math.pi*f/2)))
        wait('i=>Math.abs(t.state(i).time-.45)<.025',arg=i)
        # Wait through the wheel's coast. The selected cue must stay fixed.
        p.wait_for_timeout(450)
        quarter=js('i=>t.state(i).time',i)
        assert abs(quarter-.45)<.025
        get('Cue button').tap()
        wait('i=>t.state(i).time===0',arg=i)
        sign=1 if i==0 else -1
        swipe(pitch,lambda f,b:(0,-sign*.25*(b['height']-30)*f))
        wait('s=>Math.abs(t.state(0).speed-(1+s*.04))<.002',arg=sign)
        trim=js("t.state(0).speed")
        pitch.dblclick()
        wait('()=>t.state(0).speed===1')
        get('Mode button').tap()
        expect(pitch).to_have_attribute('aria-valuemax','6')
        swipe(pitch,lambda f,b:(0,-sign*.25*(b['height']-30)*f))
        wait('args=>Math.abs(t.state(args[0]).tune-args[1]*3)<.15',arg=[i,sign])
        tune=js('i=>t.state(i).tune',i)
        pitch.dblclick()
        wait('i=>t.state(i).tune===0',arg=i)
        get('Mode button').tap()
        expect(pitch).to_have_attribute('aria-valuemax','8')
        get('Loop button').tap()
        expect(get('Loop button')).to_have_attribute('aria-pressed','true')
        get('Play button').tap()
        wait("i=>t.state(i).playing && t.state(i).time>.4",arg=i)
        # A playing keyboard nudge offsets the future replacement point.
        before=js('i=>t.state(i).time',i)
        jog.press('PageUp')
        wait("a=>t.state(a[0]).time>a[1]+.225",arg=[i,before])
        get('Play button').tap()
        wait('i=>!t.state(i).playing',arg=i)
        get('Cue button').tap()
        wait('i=>t.state(i).time===0',arg=i)
        report['decks'].append(dict(quarterTurn=quarter,rate=trim,tune=tune))
    p.locator('[data-action="together"] button').tap()
    wait("()=>t.rowAt().reason==='locked' && t.state(0).time>.25")
    # Move a linked tempo fader during playback, then independently tune B.
    p.locator('#deck1 .hwPitch [role=slider]').press('PageUp')
    wait('()=>t.state(0).speed===1.016')
    p.locator('#deck1 .hwMode button').tap()
    expect(p.locator('#deck1 .hwPitch [role=slider]')).to_have_attribute('aria-valuemax','6')
    p.locator('#deck1 .hwPitch [role=slider]').press('ArrowUp')
    wait('()=>t.state(1).tune===.24 && mleko.snapshot().harmony.manualTune')
    wait('''()=>t.state(0).time>1 && t.rowAt().reason==='locked' &&
        [...document.querySelectorAll('[role=meter]')].every(el=>+el.ariaValueNow>0)''')
    report['playing']=js('''()=>({rate:t.state(0).speed,tune:t.state(1).tune,lock:t.rowAt().reason,
        difference:Math.abs(mleko.snapshot().bpmA-mleko.snapshot().bpmB)})''')
    assert report['playing']['difference']<.02
    p.locator('#deck1 .name').tap()
    p.mouse.move(1,1)
    p.screenshot(path=str(evidence/'ConductorDecksPhone.png'),full_page=True)
    p.set_viewport_size(dict(width=1512,height=982))
    p.locator('#deck0 .hwPitch [role=slider]').press('PageUp')
    wait('()=>Math.abs(t.state(0).speed-1.032)<1e-8')
    p.locator('#deck1 .hwPitch [role=slider]').press('PageDown')
    wait('()=>Math.abs(t.state(1).tune+.96)<1e-8')
    p.locator('#deck0 .name').tap()
    wait('''()=>mleko.snapshot().stems.conductor?.section==='drop' &&
      mleko.snapshot().stems.scene.progress===1 && document.getElementById('conductState').textContent==='Drop' &&
      [...document.querySelectorAll('[role=meter]')].every(el=>+el.ariaValueNow>0)''')
    p.screenshot(path=str(evidence/'ConductorDecksLive.png'),full_page=True)
    assert js('t.rowAt().reason==="locked"')
    p.locator('[data-action="together"] button').tap()
    wait('()=>!t.state(0).playing && !t.state(1).playing')
    report['stats']=js('t.stats')
    assert report['stats']['queued']==0 and report['stats']['misses']==0,report
    assert not report['requests'] and not report['errors'],report
(evidence/'conductor-performance.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
print(json.dumps(report))
