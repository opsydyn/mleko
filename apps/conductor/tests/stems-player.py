"""Offline end-to-end checks for the dedicated Stems instrument."""
import base64, io, json, math, shutil, struct, wave
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
evidence.mkdir(exist_ok=True)
score=(root/'Stems.mleko').read_text()
errors,requests,sizes=[],[],[]

def fixture():
    # Deterministic isolated components and sparse impulses. The exact
    # quantised pair is retained to check all four stereo WAV exports.
    f=io.BytesIO()
    pairs=[]
    with wave.open(f,'wb') as w:
        w.setparams((2,2,48000,0,'NONE','NONE'))
        for j in range(3*48000):
            t=math.tau*j/48000
            a=int(4000*math.sin(60*t)+3000*math.cos(388*t))
            b=int(4000*math.sin(60*t)-2000*math.cos(811*t))
            if j in (40,32700,143990): a+=12000
            pairs.append((a,b))
        w.writeframes(b''.join(struct.pack('<hh',*v) for v in pairs))
    return f.getvalue(),pairs

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),args=['--mute-audio']
) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1440,height=900))
    p.on('pageerror',lambda e:errors.append(str(e.stack or e)))
    p.on('request',lambda r:requests.append(r.url[:100]) if not r.url.startswith('blob:') else None)
    p.set_default_timeout(20000)
    js=p.evaluate; wait=p.wait_for_function; click=p.click
    p.set_content((root/'dist/Carbon-Stems.html').read_text())
    wait('()=>window.mleko && !mleko.busy && mleko.deck(0)?.separated && mleko.deck(1)?.separated')
    js("""()=>{
      window.t=mleko.transport;
      window.h=()=>mleko.snapshot().handoff;
      window.s=()=>mleko.snapshot().stems;
      window.starts=0;
      const orig=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        starts++;
        return orig.call(this,...args);
      };
    }""")
    assert js('mleko.source')==score
    assert js('h().pair.leader===31 && h().pair.follower===44 && !s().levels.some(Boolean)')
    def shot(name):
        p.mouse.move(1,1)
        p.wait_for_timeout(160)
        p.screenshot(path=str(evidence/('Stems'+name+'.png')),full_page=True)
    def row(i): return '#rack'+str(i//4)+' [data-stem="'+str(i)+'"] '
    def set_value(selector,v):
        p.locator(selector).evaluate("""(e,v)=>{
          e.value=v;
          for(const key of ['input','change'])e.dispatchEvent(new Event(key,{bubbles:true}));
        }""",str(v))
    shot('')
    for w in (320,356,375,390,412,550,700,701,810,838,890,940,941,995,1061,1151,1251,1371,1440):
        p.set_viewport_size(dict(width=w,height=900 if w>=1300 else 812 if w<=700 else 740))
        p.wait_for_timeout(60)
        size=js("""()=>{
          const out=[];
          for(const e of document.querySelectorAll('main button,#top button,.strip,.track,#mix,.stemRow input')){
            if(!e.offsetWidth)continue;
            const r=e.getBoundingClientRect(),b=e.closest('.deck,#master,#top,#stage,main').getBoundingClientRect();
            if(r.left<b.left-1||r.right>b.right+1||r.width<1||r.height<1)out.push(e.className||e.id);
          }
          for(const el of [intro,clock]){
            const r=el.getBoundingClientRect(),b=locks.getBoundingClientRect();
            if(r.left<b.right && r.right>b.left && r.top<b.bottom && r.bottom>b.top)out.push(el.id);
          }
          return {w:innerWidth,scroll:document.body.scrollWidth,out};
        }""")
        assert not size['out'] and size['w']==size['scroll'],size
        sizes.append(size)
        if w==390:
            shot('Phone')
            click(row(5)+'.stemEdit')
            assert js('studio.scrollWidth<=studio.clientWidth+1')
            shot('PhoneEditor')
            click('#ce-close')
    click('#stemToggle')
    assert not p.is_visible('#rack0')
    click('#stemToggle')
    assert p.is_visible('#rack1')
    click(row(7)+'.stemEdit')
    assert p.input_value('#ce-stem-role')=='harmony' and p.input_value('#ce-stem-deck')=='1'
    assert p.input_value('#ce-stem-by')=='0'
    shot('Editor')
    p.select_option('#ce-stem-motion','veil')
    p.select_option('#ce-stem-by','1')
    set_value('#ce-stem-duck-range',.61)
    set_value('#ce-stem-depth',.52)
    text=p.input_value('#ce-code')
    assert 'motion: veil, depth: 0.52' in text and 'by: dawn.drums, depth: 0.61' in text
    p.fill('#ce-code',text.replace('motion: veil','motion: bad'))
    assert p.is_disabled('#ce-apply') and js('mleko.source')==score
    text=text.replace('by: dawn.drums, depth: 0.61','by: dawn.bass, depth: 0.47')
    p.fill('#ce-code',text)
    assert p.input_value('#ce-stem-by')=='2'
    with p.expect_download() as saved:click('#ce-save')
    assert saved.value.suggested_filename=='Carbon-Stems.mleko'
    assert saved.value.path().read_text()==text
    click('#ce-apply')
    assert js('mleko.plan.stems[7].by===2 && mleko.plan.stems[7].duck===.47')
    click('#edit')
    p.fill('#ce-code',score)
    click('#ce-apply')
    wait("()=>!document.getElementById('notice').textContent")
    click('#together')
    wait("()=>h()?.phase==='mixing' && h().progress>.25")
    assert js("s().levels.filter(v=>v>0).length>3")
    # Changes to strips are audible on the current queue.
    assert js("""()=>{
      const previous=starts, progress=h().progress;
      const press=(index,button)=>document.querySelector('.stemRow[data-stem="'+index+'"] .'+button).click();
      press(2,'stemSolo');
      if(!mleko.plan.stems[2].solo||s().gains[0]||s().lights[3])return false;
      press(2,'stemMute');
      if(s().gains.slice(0,4).some(Boolean))return false;
      press(2,'stemMute');
      press(2,'stemSolo');
      return starts===previous && h().progress>=progress && h().phase==='mixing';
    }""")
    set_value(row(0)+'input',61)
    assert js('mleko.plan.stems[0].gain===.61 && s().gains[0]===.61')
    set_value(row(0)+'input',100)
    p.keyboard.press('t')
    assert js('!mleko.plan.timbre.enabled && h().phase==="mixing"')
    p.keyboard.press('t')
    assert js('mleko.source')==score
    wait('()=>h().progress>.42')
    shot('Live')
    wait("()=>h().phase==='landed'")
    assert js("h().leader===1 && h().shiftB===0")
    shot('Arrival')
    click('#together')
    assert js('t.stats.misses===0')
    click('#motion')
    assert p.get_attribute('#motion','aria-pressed')=='true'
    click('#motion')
    audio,pairs=fixture()
    # Decode an independent reference in Chromium. 16-bit integer to float
    # conversion is codec dependent (positive and negative denominators).
    raw=js("""async data=>{
      const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      const b=await new OfflineAudioContext(2,1,48000).decodeAudioData(bytes.slice().buffer);
      const d=new DataTransfer();
      d.items.add(new File([bytes],'Calibration.wav',{type:'audio/wav'}));
      document.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,clientX:80,dataTransfer:d}));
      return [0,1].map(i=>{
        const ch=new Uint8Array(b.getChannelData(i).buffer);
        let v='';
        for(let j=0;j<ch.length;j+=16384)v+=String.fromCharCode(...ch.subarray(j,j+16384));
        return btoa(v);
      });
    }""",base64.b64encode(audio).decode())
    decoded=[struct.unpack('<'+str(len(pairs))+'f',base64.b64decode(v)) for v in raw]
    codec_peak=max(abs(decoded[lane][j]-pair[lane]/32768)
                   for j,pair in enumerate(pairs) for lane in (0,1))
    assert codec_peak<=1/32768,codec_peak
    wait("()=>!mleko.busy && mleko.deck(0)?.name==='Calibration' && mleko.deck(0).separated")
    assert js('mleko.frameAt(.2,.2).stems.levels[2]>.1')
    exports=[]
    for i,name in enumerate(('Vocals','Drums','Bass','Harmony')):
        with p.expect_download() as saved:click(row(i)+'.stemWav')
        assert saved.value.suggested_filename=='Calibration - '+name+'.wav'
        data=saved.value.path().read_bytes()
        assert len(data)==56+8*len(pairs) and data[:4]==b'RIFF'
        assert struct.unpack_from('<HHI',data,20)==(3,2,48000)
        assert struct.unpack_from('<I',data,44)[0]==len(pairs)
        exports.append(struct.iter_unpack('<ff',data[56:]))
    peak=max(abs(sum(x[lane] for x in outputs)-decoded[lane][j])
        for j,outputs in enumerate(zip(*exports)) for lane in (0,1))
    assert peak<1e-6,peak
    # Check an actual file drop and that a rejected replacement is atomic.
    js("""()=>{
      const d=new DataTransfer();
      d.items.add(new File(['invalid'], 'Broken.mp3', {type:'audio/mpeg'}));
      document.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,clientX:80,dataTransfer:d}));
    }""")
    wait('()=>!mleko.busy')
    assert js("mleko.deck(0).name==='Calibration' && mleko.deck(0).separated")
    assert not errors and not requests,(errors,requests)
    report=dict(browser=browser.version,errors=errors,requests=requests,sizes=sizes,
                files=4,frames=len(pairs),exportPeakError=peak,pcm16DecodePeakError=codec_peak,stats=js('t.stats'))
    (evidence/'stems-player.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report))
