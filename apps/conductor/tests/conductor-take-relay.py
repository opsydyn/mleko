"""Save a chosen Stem Relay cue, then recall it before, during and after the handoff."""
import hashlib
import json
import shutil
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

root=Path(__file__).resolve().parents[1]
html=(root/'dist/Carbon-Take.html').read_bytes()
score=(root/'StemRelay.mleko').read_text()
fixture='https://conductor.test/take-relay'
report=dict(playerSHA256=hashlib.sha256(html).hexdigest(),requests=[],errors=[],runs=[])

# Independently read the slot's snapshot at the exact captured audio instant.
# No calls to the production codec or writes from the test into the slot.
read_slot="""async ()=>{
  const req=indexedDB.open('mleko.conductor.session',1);
  const db=await new Promise((ok,fail)=>{req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error)});
  try{
    const get=db.transaction('slots','readonly').objectStore('slots').get('resume');
    const row=await new Promise((ok,fail)=>{get.onsuccess=()=>ok(get.result);get.onerror=()=>fail(get.error)});
    const view=new DataView(await row.blob.slice(0,20).arrayBuffer());
    const state=JSON.parse(await row.blob.slice(20,20+view.getUint32(12,true)).text());
    if(state.source!==mleko.source)throw Error('Saved score did not match playing score');
    return {time:state.decks.map(d=>d.time),handoff:state.handoff};
  }finally{db.close();}
}"""
inspect="""()=>{
  const t=mleko.transport,row=t.rowAt(),frame=mleko.snapshot(row),h=frame.handoff;
  const {kind,leader,follower,interval,shift}=h.pair;
  return {pair:{kind,leader,follower,interval,shift},phase:h.phase,leader:h.leader,
    beat:h.relay.beat,schedule:h.relay.schedule,weights:h.relay.weights,elapsed:h.elapsed,
    times:[row.timeA,row.timeB],playing:[row.playA,row.playB]};
}"""

with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    report['chromium']=browser.version
    p=browser.new_page(offline=True,viewport=dict(width=1512,height=982),reduced_motion='reduce')
    p.route(fixture,lambda r:r.fulfill(body=html,content_type='text/html; charset=utf-8'))
    p.on('request',lambda req:report['requests'].append(req.url[:100]) if req.url.startswith('http') and req.url!=fixture else None)
    p.on('pageerror',lambda err:report['errors'].append(str(err.stack or err)))
    js,wait=p.evaluate,p.wait_for_function
    p.goto(fixture)
    wait('()=>window.mleko?.take && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)',timeout=60000)
    wait('mleko.take.read().storage')
    def apply(text):
        p.click('#edit')
        p.fill('#ce-code',text)
        expect(p.locator('#ce-apply')).to_be_enabled()
        p.click('#ce-apply')
        assert js('mleko.source')==text

    for lead in [0,1]:
        def action(name):
            assert js('name=>mleko.take.act(name)',name),js('mleko.take.read()')

        js('mleko.transport.restartPair()')
        apply(score)
        if lead:
            p.click('#deck1 .hwLead button')
        assert js('mleko.plan.master')==lead
        exact=js('mleko.source')
        h=js('mleko.snapshot().handoff')
        options=[[a['leader'],a['follower']] for a in h['options']]
        print('Lead',lead,'available pairs',options,flush=True)
        assert options
        p.click('#phraseBar')
        rows=p.locator('.pairLine button')
        expect(rows).to_have_count(len(options))
        selected=1 if len(options)>1 else 0
        rows.nth(selected).click()
        initial=js(inspect)
        pair=initial['pair']
        assert [pair['leader'],pair['follower']]==options[selected]
        assert not any(initial['playing']) and abs(initial['beat'])<1e-6
        run=dict(lead=lead,options=options,selected=selected,pair=pair,schedule=initial['schedule'],checks=[])
        report['runs'].append(run)
        for stage in ['paused','mixing','landed']:
            if stage=='mixing':
                wait("()=>mleko.transport.rowAt().handoff?.relay?.beat>4.8",timeout=15000)
            if stage=='landed':
                wait("()=>mleko.transport.rowAt().handoff?.phase==='landed' && mleko.transport.rowAt().handoff.elapsed>.35",timeout=20000)
            before=js(inspect)
            if stage!='paused':
                assert before['phase']==stage and any(before['playing']),before
            assert before['pair']==pair and before['schedule']==initial['schedule']
            action('save')
            saved=js(read_slot)
            sh=saved['handoff']
            assert sh and sh['leader']==pair['leader'] and sh['follower']==pair['follower'],saved
            assert sh['landed']==(stage=='landed')
            js('()=>{mleko.transport.pause();mleko.transport.restartPair()}')
            assert js('[0,1].every(i=>mleko.transport.state(i).time===0)')
            if stage=='paused':
                # Discard even the arrangement so stale in-memory state cannot pass.
                apply((root/'Cue.mleko').read_text())
                assert not js('mleko.plan.relay')
            action('restore')
            assert js('mleko.source')==exact
            restored=js(inspect)
            assert not any(restored['playing'])
            assert restored['phase']==before['phase'] and restored['leader']==before['leader']
            assert restored['times']==saved['time'] and restored['elapsed']==sh['elapsed']
            assert restored['pair']==pair and restored['schedule']==initial['schedule']
            if stage=='paused':
                assert restored['beat']<1e-6
            elif stage=='mixing':
                assert 4.8<=restored['beat']<16 and any(0<x<1 for x in restored['weights'])
            else:
                assert restored['leader']==1-lead and restored['elapsed']>.35
                assert restored['weights']==[lead]*4+[1-lead]*4
            started=js("""async ()=>{
              if(!await mleko.transport.play())throw Error('Could not restart saved relay');
              // The synchronous launch can outlast its initial audio lead
              // on a busy machine. Sample queue row zero, not wall time.
              const row=mleko.transport.rowAt(0),h=row.handoff;
              return {phase:h.phase,leader:h.leader,beat:h.relay.beat,elapsed:h.elapsed,
                pair:[h.pair.leader,h.pair.follower],schedule:h.relay.schedule};
            }""")
            assert started['phase']==restored['phase'] and started['leader']==restored['leader']
            assert started['pair']==options[selected] and started['schedule']==initial['schedule']
            assert abs(started['beat']-restored['beat'])<1e-7 and abs(started['elapsed']-restored['elapsed'])<1e-7,(started,restored)
            summary=dict(stage=stage,phase=restored['phase'],times=restored['times'],beat=restored['beat'],
                elapsed=restored['elapsed'],leader=restored['leader'],pausedOnRecall=True,
                scheduleMatched=True,restartedAtSavedBeat=True)
            run['checks'].append(summary)
            print(summary,flush=True)
        js('mleko.transport.pause()')
        wait('mleko.transport.stats.activeSources===0',timeout=10000)
        run['stats']=js('mleko.transport.stats')
    assert any(r['selected'] for r in report['runs'])
    assert not report['errors'] and not report['requests'],report
    action('forget')

(root/'evidence').mkdir(exist_ok=True)
(root/'evidence/conductor-take-relay.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
