"""Operate both Effect Knobs decks in the packaged player with networking disabled."""
import hashlib
import json
import math
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
player = (root / 'dist/Carbon-Conductor.html').read_bytes()
score = (root / 'Conductor.mleko').read_text()
report = dict(playerSHA256=hashlib.sha256(player).hexdigest(), requests=[], errors=[],
              jog=[], tune=[], solo=[], balance=[])

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    report['chromium'] = browser.version
    page = browser.new_page(offline=True, viewport=dict(width=1512, height=982),
                            reduced_motion='reduce')
    page.set_default_timeout(18000)
    page.on('pageerror', lambda e: report['errors'].append(str(e.stack or e)))
    page.on('request', lambda r: report['requests'].append(r.url[:100]))
    page.set_content(player.decode())
    js, wait = page.evaluate, page.wait_for_function
    wait("""()=>document.body.classList.contains('withHardware') && window.mleko &&
        !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)""")
    assert js('mleko.source') == score
    js("""()=>{
        window.t=mleko.transport;
        window.readMeters=()=>[0,1].map(i=>
          [...document.querySelectorAll('#deck'+i+' [role=meter]')].map(
            el=>Number(el.getAttribute('aria-valuenow'))));
    }""")

    def control(i, name):
        role = {'Jog':'[role=spinbutton]', 'Pitch':'[role=slider]'}.get(name, 'button')
        return page.locator(f'#deck{i} .hw{name} {role}')

    def state(i, field, value, tolerance=1e-6):
        wait("""([i,field,value,tolerance])=>
            Math.abs(t.state(i)[field]-value)<=tolerance""",
             arg=[i,field,value,tolerance])
        return js('([i,k])=>t.state(i)[k]', [i,field])

    def meter_state(active):
        # Read all four values in the same frame. Allow the meter fall and
        # the analyser window to expire before requiring a silent side.
        return wait("""active=>{
            const levels=readMeters();
            return levels.every((pair,i)=>pair.length===2 && pair.every(
              x=>active.includes(i) ? x>0 && x<=100 : x===0)) && levels;
        }""", arg=active).json_value()

    def turn_quarter(jog):
        jog.scroll_into_view_if_needed()
        box = jog.bounding_box()
        x, y = box['x']+box['width']/2, box['y']+box['height']/2
        radius = min(box['width'], box['height'])*.36
        # Sweep from twelve to three o'clock, away from the dead centre.
        page.mouse.move(x, y-radius)
        page.mouse.down()
        for step in range(1, 9):
            angle = math.pi*step/16
            page.mouse.move(x+radius*math.sin(angle), y-radius*math.cos(angle))
        page.mouse.up()

    pitches = [control(i,'Pitch') for i in (0,1)]
    meter_labels = []
    for i, pitch in enumerate(pitches):
        for name in ('Jog','Pitch','Play','Cue','Loop','Lead','Mode'):
            item = control(i,name)
            expect(item).to_be_visible()
            assert item.get_attribute('aria-label'), (i,name)
        expect(pitch).to_have_attribute('aria-orientation', 'vertical')
        expect(pitch).to_have_attribute('aria-valuemin', '-8')
        expect(pitch).to_have_attribute('aria-valuemax', '8')
        meters = page.locator(f'#deck{i} [role=meter]')
        expect(meters).to_have_count(2)
        for meter in meters.all():
            expect(meter).to_be_visible()
            assert meter.get_attribute('aria-valuetext')
            meter_labels.append(meter.get_attribute('aria-label'))
    assert all(meter_labels) and len(set(meter_labels)) == 4
    report['meters'] = meter_labels
    report['silent'] = meter_state([])

    for i in range(2):
        jog, cue, loop = (control(i,name) for name in ('Jog','Cue','Loop'))
        turn_quarter(jog)
        quarter = state(i,'time',.45,.025)
        # Zero the wheel before testing the smaller keyboard deltas so that
        # mouse-coordinate rounding cannot mask an incorrect fine nudge.
        cue.click()
        state(i,'time',0)
        jog.press('PageUp')
        page_step = state(i,'time',.225,.0001)
        jog.press('ArrowRight')
        step = state(i,'time',.225+1.8/96,.0001)
        jog.press('Shift+ArrowLeft')
        fine = state(i,'time',.225+1.8/96-1.8/960,.0001)
        report['jog'].append(dict(quarter=quarter,page=page_step,step=step-page_step,
                                  fine=fine-step))
        assert js('i=>t.state(1-i).time===0 && !t.state(i).playing',i)
        cue.click()
        state(i,'time',0)
        for enabled in (True,False):
            loop.click()
            expect(loop).to_have_attribute('aria-pressed',str(enabled).lower())
            assert js('i=>t.state(i).loop',i) is enabled
            assert not js('i=>t.state(1-i).loop',i)
    assert js('mleko.source') == score

    # While armed both faders follow the leader. Once unlocked, positive
    # and negative trim must coexist on the two decks.
    for i in (1,0):
        lead = control(i,'Lead')
        lead.click()
        expect(lead).to_have_attribute('aria-pressed','true')
        expect(control(1-i,'Lead')).to_have_attribute('aria-pressed','false')
        assert js('mleko.plan.master') == i
        before = js('mleko.source')
        pitches[1-i].press('ArrowUp')
        state(i,'speed',1.0032)
        for pitch in pitches:
            expect(pitch).to_have_attribute('aria-valuenow','0.32')
        pitches[i].dblclick()
        state(i,'speed',1)
        assert js('mleko.source') == before
    assert js('mleko.source') == score
    page.click('[data-action="beatLock"] button')
    wait('()=>!mleko.plan.lock.enabled')
    unlocked = js('mleko.source')
    pitches[0].press('End')
    pitches[1].press('Home')
    report['independentSpeeds'] = [state(0,'speed',1.08),state(1,'speed',.92)]
    for i,pitch in enumerate(pitches):
        pitch.dblclick()
        state(i,'speed',1)
    assert js('mleko.source') == unlocked
    page.click('[data-action="beatLock"] button')
    wait('()=>mleko.plan.lock.enabled')
    assert js('mleko.source') == score

    for i,pitch in enumerate(pitches):
        mode, play, cue = (control(i,name) for name in ('Mode','Play','Cue'))
        mode.click()
        expect(pitch).to_have_attribute('aria-valuemin','-6')
        expect(pitch).to_have_attribute('aria-valuemax','6')
        pitch.press('ArrowUp')
        report['tune'].append(state(i,'tune',.24))
        state(1-i,'tune',0)
        state(i,'speed',1)
        # Start far enough from zero to distinguish cue from normal advance.
        control(i,'Jog').press('PageUp')
        state(i,'time',.225,.0001)
        play.click()
        wait("i=>t.state(i).playing && !t.state(1-i).playing && t.state(i).time>1",arg=i)
        report['solo'].append(meter_state([i]))
        cue.click()
        wait("i=>t.state(i).playing && t.state(i).time<.9",arg=i)
        play.click()
        wait("()=>!t.state(0).playing && !t.state(1).playing")
        cue.click()
        state(i,'time',0)
        pitch.dblclick()
        state(i,'tune',0)
        mode.click()
        expect(pitch).to_have_attribute('aria-valuemax','8')
        assert js('mleko.source') == score

    page.click('[data-action="together"] button')
    wait("()=>t.rowAt().reason==='locked' && t.state(0).playing && t.state(1).playing")
    report['both'] = meter_state([0,1])
    balance = page.locator('.hwBalance [role=slider]')
    for i,key in enumerate(('Home','End')):
        balance.press(key)
        wait('i=>mleko.snapshot().mix===i',arg=i)
        report['balance'].append(meter_state([i]))
        assert js("t.rowAt().reason==='locked'")
    page.click('[data-action="auto"] button')
    page.click('[data-action="together"] button')
    wait("()=>!t.state(0).playing && !t.state(1).playing")
    report['paused'] = meter_state([])
    report['stats'] = js('t.stats')
    assert js('mleko.source') == score
    assert not report['requests'] and not report['errors'],report
    assert report['stats']['queued']==0 and report['stats']['misses']==0,report

output = root / 'evidence/conductor-decks.json'
output.parent.mkdir(exist_ok=True)
output.write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
print(json.dumps(report,allow_nan=False))
