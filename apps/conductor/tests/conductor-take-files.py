"""Prove portable source/PCM integrity, PFL isolation and transactional deck recall."""
import io
import json
import hashlib
import math
import shutil
import struct
import wave
import zlib
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
out=root/'evidence'
out.mkdir(exist_ok=True)
html=(root/'dist/Carbon-Take.html').read_bytes()
url='https://conductor.test/set'
report=dict(playerSHA256=hashlib.sha256(html).hexdigest(),requests=[],errors=[])
score='''score "Channel check" {
  source dawn : Deck = local(ink: ice, trim: 1, tempo: 120bpm, origin: 0ms)
  source dusk : Deck = local(ink: peach, trim: 1, tempo: 120bpm, origin: 0ms)
  carbon(master: dawn, cycle: 8beat) {
    hotcue(dawn, pad: 2, at: 1beat)
    beatloop(dusk, at: 2beat, length: 2beat, enabled: false)
    at(0beat, mix: 0, pull: 0.5, scatter: 0.2)
  }
}'''
# Channel-separated calibration carriers. At a fully left deck fader,
# only A can reach main. The selected B is on the other physical channel.
def tone(i):
    dst=io.BytesIO()
    with wave.open(dst,'wb') as w:
        w.setparams((2,2,24000,0,'NONE',''))
        one=bytearray(4*24000)
        for n in range(24000):
            struct.pack_into('<h',one,4*n+2*i,int(5800*math.sin(2*math.pi*[317,613][i]*n/24000)))
        w.writeframes(one*10)
    return dst.getvalue()
a,b=tone(0),tone(1)

def unpack(data):
    assert data[:8]==b'MLEKOSES'
    version,size,crc=struct.unpack('<III',data[8:20])
    assert version==1 and zlib.crc32(data[20:20+size])==crc
    return json.loads(data[20:20+size]),data[20+size:]

def measure(data):
    with wave.open(io.BytesIO(data),'rb') as w:
        assert w.getsampwidth()==3 and w.getnchannels()==2
        rate=w.getframerate()
        n=w.getnframes()
        pcm=w.readframes(n)
    left=[int.from_bytes(pcm[i:i+3],'little',signed=True)/8388608 for i in range(0,len(pcm),6)]
    right=max(abs(int.from_bytes(pcm[i+3:i+6],'little',signed=True)) for i in range(0,len(pcm),6))
    size=rate//50
    blocks=[math.sqrt(sum(x*x for x in left[i:i+size])/size) for i in range(0,n-size+1,size)]
    first=next(i for i,x in enumerate(blocks) if x>.06)
    final=max(i for i,x in enumerate(blocks) if x>.06)
    quiet=sum(x<.00001 for x in blocks[first:final])
    assert first<10 and final>=len(blocks)-10 and quiet>=10 and right==0,(blocks,right)
    return dict(frames=n,rate=rate,silentMainBlocks=quiet,blockSeconds=.02,
                mainPeak=max(map(abs,left)),peakPflLeakLsb=right)

with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    p=browser.new_page(offline=True,viewport={'width':1340,'height':940},reduced_motion='reduce')
    p.on('pageerror',lambda e:report['errors'].append(str(e.stack or e)))
    p.on('request',lambda r:report['requests'].append(r.url[:80]) if r.url.startswith('http') and r.url!=url else None)
    p.route(url,lambda r:r.fulfill(body=html,content_type='text/html; charset=utf-8'))
    p.goto(url)
    j,w=p.evaluate,p.wait_for_function
    w('()=>window.mleko?.take && !mleko.take.read().busy',timeout=60000)
    def key(name):return p.locator('[data-take="'+name+'"] button')
    def download(which):
        with p.expect_download() as d:key(which).click()
        return d.value.path().read_bytes()
    def drop(data):
        # Use the real document file-drop handlers and native confirmation.
        p.evaluate("""()=>{
          const file=document.createElement('input');file.type='file';file.id='probe-drop';file.hidden=true;
          file.onchange=()=>{
            const dt=new DataTransfer();dt.items.add(file.files[0]);
            for(const name of ['dragenter','dragover','drop'])
              document.dispatchEvent(new DragEvent(name,{dataTransfer:dt,bubbles:true,cancelable:true}));
            file.remove();
          };document.body.append(file);
        }""")
        p.locator('#probe-drop').set_input_files(dict(name='Probe.mleko-session',mimeType='application/octet-stream',buffer=data))
        key('confirm').click()
        w('!mleko.take.read().busy')
    def state():
        return j("""()=>({source:mleko.source,frames:mleko.take.read().frames,
          decks:[0,1].map(i=>({name:mleko.deck(i).name,...mleko.transport.state(i)}))})""")
    p.click('#edit');p.locator('#ce-code').fill(score);p.click('#ce-apply')
    for i,data in enumerate([a,b]):
        p.locator('#deck'+str(i)+' input.local').set_input_files(dict(name=['Line A.wav','Phones B.wav'][i],mimeType='audio/wav',buffer=data))
    w("!mleko.take.read().busy && mleko.take.read().files===2")
    j("""async ()=>{
      const t=mleko.transport;
      for(const i of [0,1])t.setLoop(i,true);
      mleko.performance.act('pfl',1);
      mleko.performance.act('mode',0,'cue');
      await t.play();
    }""")
    w("mleko.performance.read().meter.momentary>-60")
    key('record').click()
    w("mleko.take.read().status==='recording' && mleko.take.read().seconds>.45")
    j("document.querySelector('#mute').click()")
    p.wait_for_timeout(520)
    j("document.querySelector('#mute').click()")
    p.wait_for_timeout(500)
    key('stop').click()
    w("mleko.take.read().status==='ready'")
    j('mleko.transport.pause()')
    raw=download('wav')
    report['capture']=measure(raw)
    print('capture',report['capture'],flush=True)
    j("""()=>{
      const t=mleko.transport;t.setRate(0,.87);t.setRate(1,1.2);
      t.setTune(0,-2.5);t.setTune(1,3.25);t.seek(0,1.125);t.seek(1,2.5);
      mleko.performance.act('loop',1);
    }""")
    expected=state()
    key('session').click()
    payload=download('export')
    info,sources=unpack(payload)
    assert sources==a+b+raw
    assert info['source']==expected['source']==score.replace('at: 2beat, length: 2beat, enabled: false','at: 5beat, length: 2beat, enabled: true'),info['source']
    assert 'phones' not in info and 'pfl' not in info
    key('close').click()
    # Break the second decoder with fresh matching checksums, so failure
    # happens after the first deck is fully staged. Nothing can be swapped.
    bad=b'Not an audio stream.'
    desc=info['decks'][1]['file']
    desc.update(size=len(bad),crc=zlib.crc32(bad))
    info['decks'][0]['name']='Never install'
    info['source']=info['source'].replace('Channel check','Bad pair')
    header=json.dumps(info,separators=(',',':')).encode()
    damaged=b'MLEKOSES'+struct.pack('<III',1,len(header),zlib.crc32(header))+header+a+bad+raw
    drop(damaged)
    report['decodeRejected']=j('mleko.take.read().error')
    assert report['decodeRejected'] and state()==expected,(report,state())
    key('close').click()
    assert download('wav')==raw
    # A fresh document reanalyses both files. It cannot depend on the two
    # input elements, the previous memory buffers or an IndexedDB slot.
    p.reload()
    w('()=>window.mleko?.take && !mleko.take.read().busy',timeout=60000)
    drop(payload)
    assert state()==expected,(state(),expected,j('mleko.take.read()'))
    assert download('wav')==raw
    assert j("!mleko.take.read().slot && mleko.performance.read().phones.mode==='main'")
    key('session').click()
    _,again=unpack(download('export'))
    assert again==sources
    report.update(originalBytes=[len(a),len(b)],reexportIdentical=True,secondDeckAtomic=True,
        independentRates=[d['speed'] for d in expected['decks']],independentTunes=[d['tune'] for d in expected['decks']])
    assert not report['errors'] and not report['requests'],report
(out/'conductor-take-files.json').write_text(json.dumps(report,indent=2)+'\n')
print('PASS · PFL isolated, main mute captured, bad second file atomic, both source WAVs and take unchanged')
