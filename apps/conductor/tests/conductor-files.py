"""Exercise Conductor's local drop path in muted offline Chromium.

FFmpeg creates short in-memory diagnostic signals. No external files are
needed beyond the built instrument. Check the actual exported stems against
the decoded centre signal and guard against silent, stale and invalid loads.
"""
import base64
import hashlib
import json
from pathlib import Path
import shutil
import subprocess

from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[1]
report = dict(errors=[], requests=[], drops=[])
score = (root / 'Conductor.mleko').read_text()


def tone(channels, layout='stereo', rate=48000, codec='pcm_s16le', length=4):
    expr = '|'.join('0' if x == 0 else f'{x}*sin(2*PI*433*t)' for x in channels)
    stream = f'aevalsrc={expr}:s={rate}:d={length}:c={layout}'
    fmt = 'wav' if codec.startswith('pcm') else codec
    return subprocess.check_output(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', stream,
                                    '-c:a', codec, '-f', fmt, 'pipe:1'])


files = {
    'mono.wav': tone([.25], 'mono', rate=22050),
    'silence.wav': tone([0, 0], rate=44100),
    'side.flac': tone([0, .25], rate=96000, codec='flac'),
    'front.wav': tone([0, 0, .25], '3.0'),
    'quad.wav': tone([0, 0, 0, .25], 'quad'),
    'rear.wav': tone([0, 0, 0, .25, 0], '5.0'),
    'centre.wav': tone([0, 0, .25, 0, 0, 0], '5.1'),
    'effects.wav': tone([0, 0, 0, .25, 0, 0], '5.1'),
    'hot.wav': tone([.9, .45, 0, 0, .9, .45], '5.1'),
    'rear-centre.wav': tone([0, 0, 0, 0, .25, 0, 0], '6.1'),
    'wide.wav': tone([0, 0, 0, 0, .25, 0, 0, .125], '7.1'),
    'bad.mp3': b'This is not a decodable recording.',
    'empty.wav': b'',
}

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    report['chromium'] = browser.version
    page = browser.new_page(offline=True, reduced_motion='reduce')
    page.on('pageerror', lambda e: report['errors'].append(str(e.stack or e)))
    page.on('request', lambda r: report['requests'].append(r.url[:120]))
    js, wait = page.evaluate, page.wait_for_function
    html = (root / 'dist/Carbon-Conductor.html').read_bytes()
    page.set_content(html.decode())
    wait('()=>window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)')
    js("""files=>{
      window.t=mleko.transport;
      window.names=()=>[0,1].map(i=>mleko.deck(i).name);
      window.sendDrop=(side,names)=>{
        const transfer=new DataTransfer(), x=innerWidth*(side ? .75 : .25);
        for(const name of names){
          const bytes=Uint8Array.from(atob(files[name]),c=>c.charCodeAt(0));
          transfer.items.add(new File([bytes],name,{type:'audio/'+name.split('.').at(-1)}));
        }
        const overlay=document.getElementById('drop');
        for(const type of ['dragenter','dragover','drop']){
          const e=new DragEvent(type,{dataTransfer:transfer,bubbles:true,cancelable:true,clientX:x});
          document.dispatchEvent(e);
          if(type==='dragover' && (!e.defaultPrevented || overlay.hidden ||
              !overlay.children[side].classList.contains('hot')))throw Error('Missing target');
          if(type==='drop' && (!e.defaultPrevented || !overlay.hidden))throw Error('Drop not handled');
        }
      };
      // Read the real float WAV blobs, without writing to the host.
      window.sumStems=async i=>{
        const blobs=[],capture=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
        URL.createObjectURL=blob=>{blobs.push(blob);return capture.call(URL,blob);};
        HTMLAnchorElement.prototype.click=()=>{};
        try{document.querySelectorAll('#rack'+i+' .stemWav').forEach(w=>w.click());}
        finally{URL.createObjectURL=capture;HTMLAnchorElement.prototype.click=click;}
        if(blobs.length!==4)throw Error('Expected four stem downloads');
        const waves=await Promise.all(blobs.map(async b=>new Float32Array(await b.arrayBuffer(),56)));
        const sum=[0,0];
        let mismatch=0;
        for(let j=0;j<waves[0].length;j++){
          const sample=waves.reduce((v,a)=>v+a[j],0);
          if(!Number.isFinite(sample))throw Error('Nonfinite export');
          sum[j%2]=Math.max(sum[j%2],Math.abs(sample));
          if(j%2)mismatch=Math.max(mismatch,Math.abs(waves.reduce((v,a)=>v+a[j-1],0)-sample));
        }
        return {samples:waves[0].length/2,peaks:sum,mismatch};
      };
    }""", {name: base64.b64encode(data).decode() for name, data in files.items()})

    def drop(side, *names, supersede=None):
        before = js('names()')
        js("""([side,files,replaced])=>{
          if(replaced)sendDrop(side,[replaced]);
          sendDrop(side,files);
        }""", [side, names, supersede])
        wait('()=>!mleko.busy')
        actual = js('names()')
        expected = before[:]
        for j, name in enumerate(names):
            if name not in ('bad.mp3', 'empty.wav'):
                expected[side if len(names) == 1 else j] = Path(name).stem
        assert expected == actual, (names, expected, actual, page.inner_text('#notice'))
        assert js('mleko.source') == score
        assert js('''[0,1].every(i=>mleko.deck(i).separated &&
          document.querySelector('#deck'+i).getAttribute('aria-busy')==='false')''')
        report['drops'].append(dict(files=names, decks=actual, superseded=supersede))

    def exported(i, left, right, same=False):
        data = js('i=>sumStems(i)', i)
        assert abs(data['samples'] - 4*48000) <= 1, data
        for observed, target in zip(data['peaks'], (left, right)):
            assert abs(observed-target) < (.000001 if not target else .001), data
        if same:
            assert data['mismatch'] < 1e-6, data
        report['drops'][-1][f'export{i}'] = data

    def play():
        page.click('[data-action="together"] button')
        wait('()=>t.state(0).playing && t.state(1).playing && !!mleko.snapshot().stems.conductor')
        wait('()=>[0,1].every(i=>t.state(i).time>.15)')
        frame = js('''()=>{
          const {levels,lights,gains,conductor}=mleko.snapshot().stems;
          if(![...levels,...lights,...gains].every(Number.isFinite))throw Error('Invalid playback');
          return {levels,sources:conductor.sources,reason:t.rowAt().reason};
        }''')
        report['drops'][-1]['playback'] = frame
        return frame

    drop(0, 'mono.wav', 'silence.wav')
    exported(0, .25, .25, same=True)
    exported(1, 0, 0, same=True)
    frame = play()
    assert max(frame['levels'][:4]) > .1 and not any(frame['levels'][4:]), frame
    assert 1 not in frame['sources'] and 0 in frame['sources'], frame
    before = js('t.state(0).time')
    drop(1, 'bad.mp3')
    assert 'Deck B could not read' in page.inner_text('#notice')
    assert js('t.state(0).playing && t.state(1).playing')
    drop(1, 'side.flac')
    assert js('t.state(0).playing && !t.state(1).playing && !mleko.snapshot().stems.conductor')
    assert js('t.state(0).time') > before
    exported(1, 0, .25)
    frame = play()
    assert min(max(frame['levels'][i:i+4]) for i in (0, 4)) > .1
    page.click('[data-action="together"] button')
    drop(0, 'empty.wav')
    assert 'Deck A could not read' in page.inner_text('#notice')
    drop(0, 'centre.wav', supersede='silence.wav')
    exported(0, .25 * .5**.5, .25 * .5**.5, same=True)
    frame = play()
    assert max(frame['levels'][:4]) > .1, frame
    page.click('[data-action="together"] button')
    drop(0, 'hot.wav', 'effects.wav')
    exported(0, 1, .5)
    exported(1, 0, 0)
    drop(0, 'front.wav', 'quad.wav')
    exported(0, .25 * .5**.5, .25 * .5**.5, same=True)
    exported(1, 0, .125)
    drop(0, 'rear.wav', 'rear-centre.wav')
    exported(0, .25 * .5**.5, 0)
    exported(1, .125, .125, same=True)
    drop(1, 'wide.wav')
    exported(1, .125, .0625)
    drop(0, 'silence.wav', 'silence.wav')
    frame = play()
    assert not any(frame['levels']) and frame['sources'] == [3]*4, frame
    page.click('[data-action="together"] button')
    report['playerSHA256'] = hashlib.sha256(html).hexdigest()
    report['stats'] = js('t.stats')
    assert not report['errors'] and not report['requests'] and not report['stats']['misses'], report

output = root / 'evidence/conductor-files.json'
output.parent.mkdir(exist_ok=True)
output.write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
print(f"Offline file checks passed, {len(report['drops'])} drops in Chromium {browser.version}")
