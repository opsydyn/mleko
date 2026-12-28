"""Compare the final stereo output of the packaged Conductor player.

Run the two bundled recordings through the original player twice. Change
only the Adaptive switch. Use a render clock to drive the rolling queue,
keeping the native separator, timing, pitch, effects and output guard in
the signal path. Only summary measurements leave the browser.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--reference',type=Path,help='Also compare both renders with an earlier packaged player')
target=parser.add_mutually_exclusive_group()
target.add_argument('--port',action='store_true',help='Compare Port with the original Stage player')
target.add_argument('--stage',action='store_true',help='Compare Stage with the original Take player')
target.add_argument('--take',action='store_true',help='Use Take with its recorder idle and compare with Cue')
target.add_argument('--cue', action='store_true', help='Use Cue with its default routing, compare to standard Conductor')
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
name='Port' if args.port else 'Stage' if args.stage else 'Take' if args.take else 'Cue' if args.cue else 'Conductor'
player = (root / ('dist/Carbon-'+name+'.html')).read_bytes()
score = (root / ('Stage.mleko' if args.port else 'Take.mleko' if args.stage else 'Cue.mleko' if args.take else 'Conductor.mleko')).read_text()
seconds = 20
errors = []

# Use one fresh frame per mode so there is no previous mix state, echo
# history or compressor gain reduction when either performance begins.
install = """seconds=>{
  const sr=48000;
  window.AudioContext=class extends OfflineAudioContext {
    constructor(){
      super(2,(seconds+1)*sr,sr);
      window.ctx=this;
    }
    // The player requests user-gesture resume on a suspended live device.
    get state(){return 'running';}
  };
  window.setInterval=()=>0;
  const start=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(at,...args){
    if(this.context===window.ctx)window.launch??=Math.round(at*sr);
    return start.call(this,at,...args);
  };
}"""

perform = """async ({adaptive,seconds})=>{
  if(!adaptive)document.getElementById('sceneLock').click();
  const {plan,transport:t}=mleko;
  if(plan.conduct.enabled!==adaptive || !plan.counterpoint.enabled)
    throw Error('Wrong arrangement mode');
  if(!await t.play())throw Error('Could not start both decks');
  const sr=ctx.sampleRate, stride=sr/100, points=[], sections=[];
  const stops=Array.from({length:(seconds+1)*10-1},(_,i)=>ctx.suspend((i+1)/10));
  const rendering=ctx.startRendering();
  for(const stop of stops){
    await stop;
    t.pump();
    // Inspect each 100 Hz automation row while it is in the queue.
    while(points.length<seconds*100 &&
          (launch+points.length*stride)/sr < ctx.currentTime+.1){
      const sample=points.length*stride;
      const row=t.rowAt((launch+sample)/sr);
      const frame=mleko.snapshot(row);
      if(row.reason!=='locked'||!row.playA||!row.playB||frame.mix!==.5)
        throw Error('Expected centred, locked pair at '+sample);
      const c=frame.stems.conductor;
      if(!frame.stems.scene||!!c!==adaptive)throw Error('Incorrect scene mode');
      points.push([row.timeA,row.timeB,row.harmony.shiftA,row.harmony.shiftB]);
      if(c && sections.at(-1)?.kind!==c.section)
        sections.push({start:sample,kind:c.section,focus:c.focus?'B':'A',beat:c.at});
    }
    await ctx.resume();
  }
  const buffer=await rendering;
  if(t.stats.misses || points.length!==seconds*100)throw Error('Incomplete render');
  // Retain float samples in memory for comparison, never encode or export audio.
  parent[adaptive?'adaptive':'fixed']={buffer,points,launch,sections};
  return {launch,volume:t.volume,stats:t.stats};
}"""

compare = """async seconds=>{
  const {adaptive:a,fixed:b}=window, sr=a.buffer.sampleRate;
  if(a.launch!==b.launch || b.buffer.sampleRate!==sr)
    throw Error('Mismatched starts');
  for(const [i,row] of a.points.entries()){
    if(!row.every((x,k)=>Number.isFinite(x) && x===b.points[i][k]))
      throw Error('Different deck positions or pitch at row '+i);
  }

  // Measure Chromium's compressor lookahead separately. Do not include
  // scheduling lead or processor latency in the quiet-run measurement.
  const probe=new OfflineAudioContext(2,sr/10,sr), pulse=probe.createBufferSource();
  pulse.buffer=probe.createBuffer(2,sr/10,sr);
  pulse.buffer.getChannelData(0)[512]=.2;
  pulse.connect(probe.createDynamicsCompressor()).connect(probe.destination);
  pulse.start();
  const latency=(await probe.startRendering()).getChannelData(0).findIndex(v=>v>.001)-512;
  const start=a.launch+latency, frames=seconds*sr;
  if(latency<0 || start+frames>Math.min(a.buffer.length,b.buffer.length))
    throw Error('Invalid analysis window');
  const channels=mix=>[0,1].map(k=>mix.buffer.getChannelData(k).subarray(start,start+frames));
  const first=channels(a), second=channels(b);
  // Independent fourth-order Butterworth low-pass on the *final* output.
  // Filter once across the whole take so state survives section changes.
  const cutoff=120;
  function lowpass(x){
    const y=new Float64Array(x);
    const w=2*Math.PI*cutoff/sr, cos=Math.cos(w);
    for(const theta of [Math.PI/8,3*Math.PI/8]){
      const alpha=Math.sin(w)*Math.cos(theta);
      const b=(1-cos)/(2*(1+alpha)), a1=-2*cos/(1+alpha), a2=(1-alpha)/(1+alpha);
      let z1=0,z2=0;
      for(let i=0;i<y.length;i++){
        const u=y[i]*b, v=u+z1;
        z1=2*u+z2-a1*v;
        z2=u-a2*v;
        y[i]=v;
      }
    }
    return y;
  }
  const lowA=first.map(lowpass),lowB=second.map(lowpass);
  const db=power=>Number((10*Math.log10(Math.max(1e-20,power))).toFixed(3));
  function measure([left,right],low,lo,hi){
    let peak=0, l=0,r=0,lr=0,side=0,bass=0,quiet=0,longest=0,clipped=0;
    for(let i=lo;i<hi;i++){
      const x=left[i],y=right[i],p=Math.max(Math.abs(x),Math.abs(y));
      if(!Number.isFinite(p))throw Error('Non-finite stereo sample at '+i);
      peak=Math.max(peak,p);
      if(p>=1)clipped++;
      l+=x*x; r+=y*y; lr+=x*y; side+=((x-y)/2)**2;
      bass+=low[0][i]**2+low[1][i]**2;
      quiet=p<.0001 ? quiet+1 : 0;
      longest=Math.max(quiet,longest);
    }
    const n=hi-lo;
    return {peakDbFS:db(peak*peak),clippedFrames:clipped,rmsDbFS:db((l+r)/(2*n)),
      leftRmsDbFS:db(l/n),rightRmsDbFS:db(r/n),sideRmsDbFS:db(side/n),lowpassRmsDbFS:db(bass/(2*n)),
      correlation:Number((lr/Math.sqrt(l*r)).toFixed(5)),
      longestBelowMinus80DbMs:Number((1000*longest/sr).toFixed(3))};
  }
  function windowStats(lo,hi){
    let energy=0,aa=0,bb=0,ab=0;
    for(let i=lo;i<hi;i++)for(let k=0;k<2;k++){
      const a=first[k][i],b=second[k][i];
      energy+=(a-b)**2; aa+=a*a; bb+=b*b; ab+=a*b;
    }
    // Squared norm of (a / ||a|| - b / ||b||) rejects differences due
    // solely to a constant gain change in this window.
    return {adaptive:measure(first,lowA,lo,hi),fixed:measure(second,lowB,lo,hi),
      differenceRmsDbFS:db(energy/(2*(hi-lo))),
      levelMatchedDifferenceDb:db(2-2*ab/Math.sqrt(aa*bb))};
  }
  return {sampleRate:sr,frames,latencyFrames:latency,matchedClockRows:a.points.length,lowpassHz:cutoff,
    ...windowStats(0,frames),
    sections:a.sections.map(({start,kind,focus,beat},i)=>{
      const end=a.sections[i+1]?.start??frames;
      return {kind,focus,beat,startSeconds:start/sr,endSeconds:end/sr,...windowStats(start,end)};
    })};
}"""

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True, reduced_motion='reduce')
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url[:80]))
    runs = {}
    for mode in ['adaptive', 'fixed']:
        page.evaluate("document.body.appendChild(document.createElement('iframe')); void 0")
        frame = page.main_frame.child_frames[-1]
        frame.evaluate(install, seconds)
        frame.set_content(player.decode())
        frame.wait_for_function('()=>window.mleko && !mleko.busy && mleko.deck(0)?.separated && mleko.deck(1)?.separated')
        assert frame.evaluate('mleko.source') == (root/(name+'.mleko')).read_text()
        runs[mode] = frame.evaluate(perform, dict(adaptive=mode == 'adaptive', seconds=seconds))
    report = page.evaluate(compare, seconds)
    if args.reference:
        reference = args.reference.read_bytes()
        report['referenceSHA256'] = hashlib.sha256(reference).hexdigest()
        report['parity'] = {}
        for mode in ['adaptive','fixed']:
            page.evaluate("mode=>{window.original=window[mode];document.body.appendChild(document.createElement('iframe'))}",mode)
            frame = page.main_frame.child_frames[-1]
            frame.evaluate(install, seconds)
            frame.set_content(reference.decode())
            frame.wait_for_function('()=>window.mleko && !mleko.busy && mleko.deck(0)?.separated && mleko.deck(1)?.separated')
            assert frame.evaluate('mleko.source') == score
            frame.evaluate(perform, dict(adaptive=mode == 'adaptive', seconds=seconds))
            parity = page.evaluate("""mode=>{
              const a=window.original,b=window[mode];
              if(a.launch!==b.launch || JSON.stringify(a.points)!==JSON.stringify(b.points))
                throw Error('Position or pitch differed from reference');
              let worst=0,changed=0,compared=0;
              for(let ch=0;ch<2;ch++){
                const left=a.buffer.getChannelData(ch),right=b.buffer.getChannelData(ch);
                if(left.length!==right.length)throw Error('Different lengths');
                for(let j=0;j<left.length;j++){
                  const delta=Math.abs(left[j]-right[j]);
                  if(!Number.isFinite(delta))throw Error('Nonfinite stereo output');
                  if(delta>0)changed++;
                  if(delta>worst)worst=delta;
                  compared++;
                }
              }
              return {compared,changed,peakSampleError:worst,matchedClockRows:a.points.length};
            }""",mode)
            assert parity['peakSampleError'] < 1e-6,parity
            report['parity'][mode] = parity
    report.update(runs=runs, chromium=browser.version, errors=errors,
                  playerSHA256=hashlib.sha256(player).hexdigest())

print(json.dumps(report, indent=2))
assert not errors and runs['adaptive'] == runs['fixed']
assert report['matchedClockRows'] == seconds*100
assert [(w['kind'], w['focus']) for w in report['sections']] == [
    ('flow', 'A'), ('buildup', 'A'), ('drop', 'B'), ('breakdown', 'B'), ('drop', 'A')]
# Regression bounds for this specific pair of recordings at default level.
# They are not mastering targets or estimates of subjective sound quality.
for window in [report, *report['sections']]:
    for mode in ['adaptive', 'fixed']:
        out = window[mode]
        assert out['clippedFrames'] == 0
        assert min(out['leftRmsDbFS'], out['rightRmsDbFS']) > -55
        assert out['sideRmsDbFS'] > -60
        assert out['longestBelowMinus80DbMs'] < 20
    assert window['differenceRmsDbFS'] > -60
    assert window['levelMatchedDifferenceDb'] > -30
# Only the adaptive score rests bass during both of these passages.
# Residual low frequencies can remain in the other stems and echo tails.
for window in report['sections']:
    if window['kind'] in ('buildup', 'breakdown'):
        assert window['adaptive']['lowpassRmsDbFS'] < window['fixed']['lowpassRmsDbFS'] - 6
_, build, first_drop, rest, second_drop = [w['adaptive']['lowpassRmsDbFS'] for w in report['sections']]
assert first_drop > build + 10 and first_drop > rest + 10 and second_drop > rest + 10
path = root / 'evidence' / ('conductor-'+(name.lower()+'-' if name!='Conductor' else '')+'mix.json')
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
