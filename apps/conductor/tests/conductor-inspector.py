"""Check the real cue callbacks and read-only key inspection in offline Chromium."""
import hashlib
import json
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
evidence = root/'evidence'
evidence.mkdir(exist_ok=True)
player = (root/'dist/Carbon-Conductor.html').read_bytes()
result = dict(playerSHA256=hashlib.sha256(player).hexdigest(), errors=[], requests=[],
              widths=[1512, 701, 700, 390, 320])
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True, has_touch=True, reduced_motion='reduce',
                            viewport=dict(width=1512,height=982))
    result['chromium'] = browser.version
    page.on('pageerror',lambda e:result['errors'].append(str(e.stack or e)))
    page.on('request',lambda r:result['requests'].append(r.url[:100]))
    page.set_content(player.decode())
    js=page.evaluate
    page.wait_for_function("""()=>document.body.classList.contains('withHardware') &&
        !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)""")
    js("""()=>{
      window.t=mleko.transport;
      window.actions=[];
      for(const name of ['cuePair','cueHandoff']){
        const cue=t[name];
        t[name]=pair=>{
          const ok=cue(pair);
          actions.push({name,ok,a:pair.leader,b:pair.follower});
          return ok;
        };
      }
    }""")

    def layout(dialog,name):
        page.mouse.move(1,1)
        for width in result['widths']:
            page.set_viewport_size(dict(width=width,height=844 if width<700 else 982))
            page.wait_for_timeout(100)
            assert page.locator(dialog).evaluate("""el=>el.scrollWidth<=el.clientWidth+1 &&
                [...el.querySelectorAll('.hw button')].every(b=>b.offsetHeight>=32 &&
                    b.offsetWidth>=50 && b.scrollWidth<=b.clientWidth+1)"""), (name,width)
            if width in (1512,390):
                suffix='Phone' if width==390 else ''
                page.screenshot(path=str(evidence/f'ConductorInspector{name}{suffix}.png'))
        page.set_viewport_size(dict(width=1512,height=982))

    def resting():
        return js('[0,1].map(i=>[t.state(i).playing,t.state(i).time])')

    page.click('#keyDetails')
    keys=page.locator('.inspectKeys button')
    expect(keys).to_have_count(4)
    layout('#tonality','Harmony')
    for deck,letter in enumerate('AB'):
        spans=page.locator('.toneStrip').nth(deck).locator('button')
        before=page.get_by_role('button',name=f'Previous key on deck {letter}')
        after=page.get_by_role('button',name=f'Next key on deck {letter}')
        spans.first.click()
        expect(before).to_be_disabled()
        assert spans.count()>1
        after.press('Space')
        expect(spans.nth(1)).to_have_attribute('aria-pressed','true')
        before.tap()
        expect(spans.first).to_have_attribute('aria-pressed','true')
        spans.last.click()
        expect(after).to_be_disabled()
    assert resting()==[[False,0],[False,0]]
    result['keySpans']=[s.locator('button').count() for s in page.locator('.toneStrip').all()]
    page.click('#toneEdit')
    expect(page.locator('#ce-harmony')).to_be_visible()
    page.click('#ce-close')
    expect(keys).to_have_count(0)

    # Reopening replaces the underlying pair rows. A cancelled strike or a
    # stale callback from a previous map must not move the playhead.
    phrases=page.locator('[data-action=sceneMap] button')
    cues=page.locator('#mapPairs .inspectorCue button')
    phrases.click()
    expect(cues.first).to_have_accessible_name('Cue both')
    layout('#alignment','Phrases')
    cues.first.hover()
    page.mouse.down()
    cues.first.dispatch_event('pointercancel')
    page.mouse.up()
    expect(page.locator('#alignment')).to_be_visible()
    assert js('actions')==[]
    page.click('#mapClose')
    expect(cues).to_have_count(0)
    phrases.click()
    expect(cues).to_have_count(js('t.forecast().route.pairs.length'))
    cues.first.press('Enter')
    expect(page.locator('#alignment')).to_be_hidden()
    assert all(not playing and at>0 for playing,at in resting())
    assert js('actions')==[dict(name='cuePair',ok=True,a=31,b=44)]
    result['phraseBeats']=js('[mleko.snapshot().a.beat,mleko.snapshot().b.beat]')
    assert all(abs(x-y)<1e-6 for x,y in zip(result['phraseBeats'],[27,40]))
    js('t.restartPair()')

    page.click('#edit')
    page.fill('#ce-code',(root/'Handoff.mleko').read_text())
    page.click('#ce-apply')
    page.click('#phraseBar')
    expect(cues.first).to_have_accessible_name('Cue mix')
    assert cues.count()>=2
    layout('#alignment','Handoff')
    cues.nth(1).tap()
    expect(page.locator('#alignment')).to_be_hidden()
    assert js('mleko.snapshot().handoff.pair.follower===16 && mleko.snapshot().handoff.progress<.001')
    js('t.restartPair()')
    page.click('#phraseBar')
    cues.first.click()
    expect(page.locator('#alignment')).to_be_hidden()
    assert js('mleko.snapshot().handoff.pair.follower===44 && mleko.snapshot().handoff.progress<.001')
    result['actions']=js('actions')
    assert [action['name'] for action in result['actions']]==['cuePair','cueHandoff','cueHandoff']
    assert all(action['ok'] for action in result['actions'])
    assert not any(playing for playing,_ in resting())
    assert not result['errors'] and not result['requests'],result

(evidence/'conductor-inspector.json').write_text(json.dumps(result,indent=2)+'\n')
print(result)
