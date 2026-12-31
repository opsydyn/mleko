"""Exercise session storage through independent offline pages on one temporary origin."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser()
parser.add_argument('--source',action='store_true',help='Exercise the codec against the Cue compiler before packing')
args=parser.parse_args()
name='Cue' if args.source else 'Take'
raw=(root/f'dist/Carbon-{name}.html').read_bytes()
module=raw.decode().split('<script type="module">',1)[1]
module=module[:module.index('\n',module.index('const engine=await makeEngine(binary,'))]
declaration=(root/'src/carbon-session.mjs').read_text().split('export function ',1)[1].strip()
if args.source:
    module+='\nfunction '+declaration
else:
    assert 'function '+declaration in module,'Rebuild the Take player before running this test'
module+='\nwindow.sessionCodec=createCarbonSession(engine.carbon.check);window.initialScore=example;'
fixture='https://conductor.test/session-checks'
report={'errors':[],'requests':[]}
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    report['chromium']=browser.version
    context=browser.new_context(offline=True)
    context.route(fixture,lambda route:route.fulfill(body='<!doctype html>',content_type='text/html'))
    def open_page():
        page=context.new_page()
        page.on('pageerror',lambda err:report['errors'].append(str(err)))
        page.on('request',lambda req:report['requests'].append(req.url[:100]) if req.url!=fixture else None)
        page.goto(fixture)
        page.add_script_tag(type='module',content=module)
        page.wait_for_function('!!window.sessionCodec')
        return page
    first=open_page()
    report['write']=first.evaluate("""async ()=>{
      const c=sessionCodec;
      if(await c.info() || await c.load())throw Error('Unexpected saved data');
      const wav=new Uint8Array(44+48000*6),view=new DataView(wav.buffer);
      const tag=(i,s)=>wav.set(new TextEncoder().encode(s),i);
      const u32=(i,v)=>view.setUint32(i,v,true),u16=(i,v)=>view.setUint16(i,v,true);
      tag(0,'RIFF');u32(4,wav.length-8);tag(8,'WAVEfmt ');u32(16,16);u16(20,1);u16(22,2);
      u32(24,48000);u32(28,288000);u16(32,6);u16(34,24);tag(36,'data');u32(40,wav.length-44);
      wav[wav.length-1]=17;
      const file=new File([wav],'Stereo 🎚.wav',{type:'audio/wav'});
      const blob=await c.pack({source:initialScore,volume:.5,manual:.257,previous:.6,phase:'strike',reduced:true,
        decks:[{name:'Stereo 🎚',file,time:.5,speed:.9,tune:-2.125,loop:true},
          {name:'Last Ride',file:null,time:5,speed:1.05,tune:0,loop:false}],take:new Blob([wav])});
      const prior=(await indexedDB.databases()).length;
      if(prior!==0)throw Error('A read or pack created storage');
      await c.save(blob);
      const info=await c.info();
      if(info.size!==blob.size || !Number.isSafeInteger(info.saved))throw Error('Invalid session metadata');
      return {size:blob.size,databasesBeforeSave:prior};
    }""")
    first.close()
    second=open_page()
    report['recall']=second.evaluate("""async relay=>{
      const c=sessionCodec,original=await c.load(),snapshot=await c.unpack(original);
      if(snapshot.source!==initialScore || snapshot.decks[0].file.name!=='Stereo 🎚.wav' ||
         snapshot.decks[0].tune!==-2.125 || snapshot.previous!==.6 || snapshot.takeInfo.seconds!==1 ||
         snapshot.phase!=='strike' || snapshot.handoff!==null || snapshot.manual!==.257 || snapshot.decks[1].file!==null)throw Error('Changed session values');
      for(const blob of [snapshot.decks[0].file,snapshot.take]){
        const data=new Uint8Array(await blob.arrayBuffer());
        if(data.length!==288044 || data.at(-1)!==17 || data.subarray(44,-1).some(sample=>sample!==0))throw Error('Changed session audio');
      }
      const verify=async()=>{
        if((await c.unpack(await c.load())).manual!==.257)throw Error('Old session was overwritten');
      };
      let invalid=false;
      try{await c.save(original.slice(0,-1));}catch{invalid=true;}
      if(!invalid)throw Error('Accepted truncated session');
      await verify();
      const handoff={leader:31,follower:44,elapsed:0,landed:false};
      const next=await c.pack({...snapshot,source:relay,manual:.6,phase:null,handoff});
      const put=IDBObjectStore.prototype.put;
      let aborted=false;
      try{
        IDBObjectStore.prototype.put=function(...args){
          const request=put.apply(this,args);
          this.transaction.abort();
          return request;
        };
        await c.save(next);
      }catch{aborted=true;}
      finally{IDBObjectStore.prototype.put=put;}
      if(!aborted)throw Error('Reported success for aborted transaction');
      await verify();
      await c.save(next);
      const result=await c.unpack(await c.load());
      if(result.manual!==.6 || result.phase!==null || result.source!==relay ||
         JSON.stringify(result.handoff)!==JSON.stringify(handoff))throw Error('Slot did not update');
      const queued=[c.save(original),c.clear(),c.info(),c.load()];
      const [,,info,later]=await Promise.all(queued);
      if(info!==null || later!==null)throw Error('Clear overtaken by old save');
      return {size:original.size,reopened:true,exactBytes:true,invalidRejected:invalid,
        abortedWritePreservedSlot:aborted,replacement:true,orderedClear:true,strike:true,handoff:true};
    }""",(root/'StemRelay.mleko').read_text())
    second.close()
    third=open_page()
    report['forgotten']=third.evaluate('async ()=>await sessionCodec.info()===null && await sessionCodec.load()===null')
    third.close()
    context.close()
assert report['write']['size']==report['recall']['size']
assert report['forgotten'] and not report['errors'] and not report['requests'],report
if not args.source:
    report['playerSHA256']=hashlib.sha256(raw).hexdigest()
    (root/'evidence').mkdir(exist_ok=True)
    (root/'evidence/conductor-take-storage.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2))
