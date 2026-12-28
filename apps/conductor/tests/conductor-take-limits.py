"""Exercise both actual Take caps with accelerated, synthetic browser renders."""
import hashlib
import json
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
html=(root/'dist/Carbon-Take.html').read_bytes()
packed=html.decode()
code=(root/'src/carbon-recorder.mjs').read_text().split('export ',1)[1].strip()
offset=packed.index('function createCarbonRecorder(')
assert packed[offset:offset+len(code)]==code
report=dict(playerSHA256=hashlib.sha256(html).hexdigest(),errors=[],runs=[])
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    report['chromium']=browser.version
    # Fresh page and audio service connections for each large render. The
    # browser retains all PCM, only lengths and sample checks leave the page.
    for rate in [44100,96000]:
        page=browser.new_page(offline=True)
        page.on('pageerror',lambda e:report['errors'].append(str(e)))
        url='https://conductor.test/limits'
        page.route(url,lambda r:r.fulfill(body='<!doctype html>',content_type='text/html'))
        page.goto(url)
        page.add_script_tag(content=packed[offset:offset+len(code)])
        result=page.evaluate("""async rate=>{
          const frames=Math.min(900*rate,Math.floor((256*1024*1024-44)/6));
          const c=new OfflineAudioContext(2,frames+4096,rate);
          const dc=c.createConstantSource();
          dc.offset.value=.125;
          dc.connect(c.destination);
          let notify,count=0;
          const done=new Promise(resolve=>notify=resolve);
          const rec=createCarbonRecorder(c,dc,blob=>{if(blob){count++;notify(blob);}});
          await rec.start();
          dc.start();
          const original=await c.startRendering();
          const result=await Promise.race([done,new Promise((_,reject)=>setTimeout(()=>reject(Error(JSON.stringify(rec.state))),15000))]);
          const {blob}=result;
          const head=new DataView(await blob.slice(0,44).arrayBuffer());
          if(!rec.state.autoStopped||rec.state.status!=='ready'||count!==1||
            blob.size!==44+6*frames||result.frames!==frames||result.sampleRate!==rate||
            head.getUint32(4,true)!==blob.size-8||head.getUint32(40,true)!==frames*6||
            original.getChannelData(0).at(-1)!==.125)throw Error('Wrong automatic stop');
          // Verify every encoded frame in bounded blocks, including the last
          // partial packet at the byte limit. 0.125 is 10 00 00 in 24 bits.
          let checked=0;
          for(let pos=44;pos<blob.size;pos+=3*1024*1024){
            const bytes=new Uint8Array(await blob.slice(pos,pos+3*1024*1024).arrayBuffer());
            for(let k=0;k<bytes.length;k+=3){
              if(bytes[k]||bytes[k+1]||bytes[k+2]!==16)throw Error('Lost PCM at '+checked);
              checked++;
            }
          }
          rec.clear();
          if(rec.state.frames||rec.state.status!=='idle')throw Error('Recorder did not release');
          rec.dispose();
          return {rate,frames,seconds:frames/rate,bytes:blob.size,checkedSamples:checked,notifications:count};
        }""",rate)
        report['runs'].append(result)
        assert result['checkedSamples']==2*result['frames']
        print(result,flush=True)
        page.close()
assert not report['errors'],report
(root/'evidence').mkdir(exist_ok=True)
(root/'evidence/conductor-take-limits.json').write_text(json.dumps(report,indent=2)+'\n')
