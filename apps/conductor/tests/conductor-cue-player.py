"""Play the standalone score in a secure, offline page and use its real hardware controls."""
import hashlib
import json
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
html=(root/'dist/Carbon-Cue.html').read_bytes()
out=root/'evidence'
out.mkdir(exist_ok=True)
demo=(root/'Cue.mleko').read_text()
report=dict(playerSHA256=hashlib.sha256(html).hexdigest(),errors=[],requests=[],widths=[])
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    report['chromium']=browser.version
    page=browser.new_page(offline=True,viewport=dict(width=1512,height=1070),has_touch=True,reduced_motion="reduce")
    js=page.evaluate
    wait=page.wait_for_function
    url='https://conductor.test/cue'
    page.on('pageerror',lambda e: report['errors'].append(str(e.stack or e)))
    page.on('request',lambda r: report['requests'].append(r.url[:80]) if r.url.startswith('http') and r.url!=url else None)
    # Supply exactly the bytes on disk. No server, remote assets or network.
    page.route(url,lambda r:r.fulfill(body=html,content_type='text/html; charset=utf-8'))
    page.goto(url)
    wait('()=>window.mleko?.performance && !mleko.busy && mleko.performance.read().decks.every(d=>d.grid)',timeout=60000)
    def key(name,i=None):
        return page.locator(('' if i is None else '#deck'+str(i)+' ')+'[data-cue="'+name+'"] button')
    def read():
        return js('mleko.performance.read()')
    assert js('mleko.source')==demo
    assert read()['phones']['mode']=='main'
    assert read()['meter']['mode']=='worklet'
    for i in [0,1]:
        assert read()['decks'][i]['pads']==[0,8,16,None]
        js('i=>mleko.transport.seek(i,mleko.deck(i).grid.secondsAt(5.81+i))',i)
        key('pad-3',i).tap()
        assert read()['decks'][i]['pads'][3]==5+i
        key('clear',i).click()
        key('pad-3',i).press('Space')
        assert js('mleko.source')==demo
    key('pfl',1).click()
    assert read()['phones']['pfl']==[False,True]
    assert read()['phones']['mode']=='main'
    if not read()['phones']['four']:
        expect(key('four')).to_be_disabled()
        js('mleko.performance.act("mode",0,"four")')
        assert read()['phones']['mode']=='main'
    for mode in ['cue','split','main']:
        key(mode).click()
        assert read()['phones']['mode']==mode
    for knob in ['level','blend']:
        before=read()['phones'][knob]
        page.locator('[data-cue="'+knob+'"] [role=slider]').press('ArrowRight')
        assert read()['phones'][knob]>before
    assert js('mleko.source')==demo
    report['routing']=read()['phones']
    # An empty slot captures only. A stored one starts the stopped deck.
    key('pad-1',0).click()
    wait('mleko.transport.state(0).playing && mleko.performance.read().decks[0].beat>8.02')
    assert not js('mleko.transport.state(1).playing')
    assert 8<=read()['decks'][0]['beat']<11
    key('pad-2',1).click()
    wait("mleko.transport.state(1).playing && mleko.performance.read().decks[1].beat>16.05")
    assert 16<=read()['decks'][1]['beat']<19
    launches=js('mleko.transport.stats.launches')
    key('pad-3',0).click()
    for _ in range(3):
        key('half',0).click()
    assert js('mleko.transport.stats.launches')==launches
    expect(key('half',0)).to_be_disabled()
    key('loop',0).click()
    assert read()['decks'][0]['loop']
    expect(page.locator('[data-action=phraseLock] button')).to_contain_text('PHR HOLD')
    wait('mleko.performance.read().meter.shortTerm>-90')
    report['loop']=js("""async ()=>{
      const perf=mleko.performance,r=mleko.plan.performance[0].loop;
      const values=[];
      for(let j=0;j<42;j++){
        await new Promise(resolve=>setTimeout(resolve,32));
        values.push(perf.read().decks.map(d=>d.beat));
      }
      return {rule:r,minimum:Math.min(...values.map(v=>v[0])),maximum:Math.max(...values.map(v=>v[0])),
        wraps:values.filter((v,j)=>j&&v[0]<values[j-1][0]-.2).length,
        otherAdvance:values.at(-1)[1]-values[0][1],otherBacksteps:values.filter((v,j)=>j&&v[1]<values[j-1][1]).length};
    }""")
    loop=report['loop']
    print('loop',loop,flush=True)
    assert loop['wraps']>=2 and loop['otherBacksteps']==0 and loop['otherAdvance']>2
    assert loop['rule']['length']==.5 and loop['minimum']>=loop['rule']['at']-1e-6 and loop['maximum']<loop['rule']['at']+.5
    for _ in range(3):
        key('double',0).click()
    assert read()['decks'][0]['length']==4 and read()['decks'][0]['loop']
    page.click('#motion')
    page.mouse.move(2,2)
    page.wait_for_timeout(650)
    report['meter']=read()['meter']
    assert max(report['meter']['hold'])>-80 and -1<=report['meter']['correlation']<=1
    page.screenshot(path=out/'ConductorCueLive.png',full_page=True)
    page.click('#motion')
    before=js('mleko.transport.stats.launches')
    key('pad-0',0).click()
    assert js('mleko.transport.stats.launches')==before+1
    wait('!mleko.performance.read().decks[0].loop && mleko.performance.read().decks[0].beat<4')
    key('pad-1',1).click()
    wait('mleko.performance.read().decks[1].beat<12')
    key('loop',1).click()
    assert read()['decks'][1]['loop'],read()
    key('loop',1).click()
    assert not read()['decks'][1]['loop']
    js('mleko.transport.pause()')
    page.wait_for_timeout(600)
    key('reset').click()
    assert max(read()['meter']['hold'])<-80
    report['stats']=js('mleko.transport.stats')
    print('stats',report['stats'],flush=True)
    assert report['stats']['activeSources']==report['stats']['pendingRetirements']==0
    assert report['stats']['misses']==report['stats']['lateStarts']==0
    wait("document.getElementById('cueShort').textContent==='−∞'",timeout=7000)
    report['meterDecay']=True
    stored=js('mleko.source')
    page.locator('#edit').click()
    code=page.locator('#ce-code')
    expect(code).to_have_value(stored)
    with page.expect_download() as download:
        page.click('#ce-save')
    assert download.value.path().read_text()==stored
    report['saved']=download.value.suggested_filename
    assert report['saved']=='Carbon-Cue.mleko'
    code.fill(stored.replace('pad: 1','pad: 2',1))
    expect(page.locator('#ce-apply')).to_be_disabled()
    assert js('mleko.source')==stored
    updated=stored.replace('pad: 1, at: 0beat','pad: 1, at: 2.5beat',1)
    code.fill(updated)
    expect(page.locator('#ce-apply')).to_be_enabled()
    assert js('mleko.source')==stored
    code.evaluate("""el=>{el.scrollTop=0;el.setSelectionRange(0,0);el.blur()}""")
    page.screenshot(path=out/'ConductorCueEditor.png')
    page.click('#ce-apply')
    assert read()['decks'][0]['pads'][0]==2.5
    assert read()['phones']==report['routing']
    report.update(draftIsolated=True,applied=True,downloadMatches=True)
    for width in [1512,1280,1024,836,835,510,390,360,320]:
        page.set_viewport_size(dict(width=width,height=844 if width<1000 else 982))
        page.wait_for_timeout(160)
        check=js("""()=>{
          const buttons=[...document.querySelectorAll('[data-cue] button')];
          const nodes=[...document.querySelectorAll('.cueDeck,#cueMonitor,[data-cue]')];
          return {width:innerWidth,doc:document.documentElement.scrollWidth,buttons:buttons.length,
            clipped:nodes.filter(n=>{const r=n.getBoundingClientRect();return r.left<-.5||r.right>innerWidth+.5||r.width<1}).map(n=>n.id||n.dataset.cue),
            smallest:Math.min(...buttons.map(n=>Math.min(n.offsetHeight,n.offsetWidth)))};
        }""")
        assert check['doc']<=width and check['buttons']==23 and not check['clipped'] and check['smallest']>=24,check
        report['widths'].append(check)
        if width==390:
            wait("!document.getElementById('notice').textContent")
            page.mouse.move(1,1)
            page.screenshot(path=out/'ConductorCuePhone.png',full_page=True)
    key('pad-0',0).tap()
    wait('mleko.transport.state(0).playing')
    assert 2.5-1e-6<=read()['decks'][0]['beat']<5
    js('mleko.transport.pause()')
    page.set_viewport_size(dict(width=1400,height=950))
    js("""()=>{
      window.drop=(files)=>{
        const dt=new DataTransfer();
        for(const file of files)dt.items.add(file);
        for(const event of ['dragenter','dragover','drop'])
          document.dispatchEvent(new DragEvent(event,{bubbles:true,cancelable:true,clientX:30,dataTransfer:dt}));
      };
    }""")
    js("text=>drop([new File([text],'Saved.mleko',{type:'text/plain'})])",download.value.path().read_text())
    expect(code).to_have_value(stored)
    page.click('#ce-apply')
    assert js('mleko.source')==stored and read()['phones']==report['routing']
    report['reopenedSavedFile']=True
    # The default reference pair is replaced with a quiet, much shorter file.
    # A pinned grid allows the probe to exercise out-of-range saved positions.
    small=demo.replace('tempo: auto, origin: auto','tempo: 120bpm, origin: 0ms')
    small=small.replace('at: 0beat, length: 4beat, enabled: false','at: 8beat, length: 4beat, enabled: true',1)
    js("text=>drop([new File([text],'Short.mleko',{type:'text/plain'})])",small)
    expect(code).to_have_value(small)
    page.click('#ce-apply')
    assert read()['decks'][0]['loop']
    js("""()=>{
      const rate=24000,n=rate*2,buf=new ArrayBuffer(44+n*2),v=new DataView(buf);
      const tag=(i,s)=>[...s].forEach((ch,j)=>v.setUint8(i+j,ch.charCodeAt(0)));
      const u16=(i,x)=>v.setUint16(i,x,true),u32=(i,x)=>v.setUint32(i,x,true);
      tag(0,'RIFF');u32(4,36+n*2);tag(8,'WAVEfmt ');u32(16,16);u16(20,1);u16(22,1);
      u32(24,rate);u32(28,rate*2);u16(32,2);u16(34,16);tag(36,'data');u32(40,2*n);
      drop([new File([buf],'Boundary.wav',{type:'audio/wav'})]);
    }""")
    wait("!mleko.busy && mleko.deck(0).name==='Boundary'")
    assert not read()['decks'][0]['loop']
    assert js("document.getElementById('notice').textContent.includes('Loop bypassed')")
    key('pad-2',0).click()
    assert not js('mleko.transport.state(0).playing')
    assert js("document.getElementById('notice').textContent.includes('outside this recording')")
    assert js('mleko.source')==small
    report['shortFileSafe']=True
    assert not report['errors'] and not report['requests'],(report['errors'],report['requests'])
(out/'conductor-cue-player.json').write_text(json.dumps(report,indent=2)+'\n')
print('PASS · hardware, PCM scheduling, score, meter, mobile, local save')
