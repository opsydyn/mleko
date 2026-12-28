"""Run the standalone Handoff player for 22 seconds with its bundled recordings."""
import json, sys
variant = 'Stems' if '--stems' in sys.argv else 'Timbre' if '--timbre' in sys.argv else 'Handoff'
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    p = browser.new_page(offline=True, viewport={'width': 1440, 'height': 900})
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('request', lambda r: errors.append(r.url[:80]))
    p.set_content((root / ('dist/Carbon-'+variant+'.html')).read_text())
    p.wait_for_function('()=>window.mleko && !mleko.busy && mleko.deck(0) && mleko.deck(1)')
    p.evaluate("""()=>{
      // Capture all scheduled two-channel PCM tiles, including the launch.
      // A trimmed prefix indicates lateness even without a full underrun.
      const audit=window.tileAudit={seconds:0,trimmed:0,rateChanges:0,starts:[]};
      if(mleko.plan.timbre)audit.pcm=Array.from({length:mleko.plan.stems?16:4},()=>({energy:0,peak:0,frames:0,active:0}));
      const proto=AudioBufferSourceNode.prototype,start=proto.start;
      proto.start=function(when,offset=0,...args){
        const buffer=this.buffer;
        if(audit.pcm){
          const meter=audit.pcm[audit.starts.length%audit.pcm.length];
          let energy=0, peak=0;
          for(let lane=0;lane<2;lane++){
            const samples=buffer.getChannelData(lane);
            for(const x of samples){
              energy+=x*x;
              peak=Math.max(peak,Math.abs(x));
            }
          }
          if(!Number.isFinite(energy))throw Error('Non-finite real-time PCM');
          meter.energy+=energy;
          meter.peak=Math.max(meter.peak,peak);
          meter.frames+=buffer.length;
          if(energy>1e-9)meter.active++;
        }
        audit.seconds+=buffer.duration;
        audit.starts.push({when,duration:buffer.duration});
        if(offset>0)audit.trimmed++;
        if(buffer.sampleRate!==48000 || this.playbackRate.value!==1 || this.detune.value!==0)audit.rateChanges++;
        return start.call(this,when,offset,...args);
      };
    }""")
    p.click('#together')
    p.wait_for_function('()=>mleko.transport.rowAt().playA && mleko.transport.rowAt().playB')
    data = p.evaluate("""async()=>{
      const t=mleko.transport,first=t.rowAt(),pair=first.handoff?.pair;
      if(!pair)throw Error('No handoff offer at launch');
      const [a,b]=[0,1].map(i=>mleko.deck(i).grid);
      const phases=[],samplesByPhase={};
      const start=performance.now();
      let previous=first, samples=0, discrepancy=0, tempo=0, wrong=0, backwards=0, unlocked=0, queued=0;
      let maxIntervalError=0, last;
      do{
        const r=t.rowAt(), h=r.handoff;
        if(!h)throw Error('Handoff lost at '+(performance.now()-start)/1000);
        const beatA=a.beatAt(r.timeA),beatB=b.beatAt(r.timeB);
        if(r.reason!=='locked'||!r.playA||!r.playB)unlocked++;
        if(h.leader!==(h.phase==='landed'?1:0) || h.leader!==r.harmony.leader)wrong++;
        if(h.progress+1e-9<previous.handoff.progress || h.mix+1e-9<previous.handoff.mix ||
            r.timeA+1e-7<previous.timeA || r.timeB+1e-7<previous.timeB)backwards++;
        if(![h.progress,h.mix,h.tempo,r.rateA,r.rateB,beatA,beatB,h.shiftA,h.shiftB].every(Number.isFinite))
          throw Error('Non-finite handoff row');
        discrepancy=Math.max(discrepancy,Math.abs(beatB-beatA-pair.shift));
        tempo=Math.max(tempo,Math.abs(a.tempoAt(r.timeA)*r.rateA-b.tempoAt(r.timeB)*r.rateB));
        maxIntervalError=Math.max(maxIntervalError,Math.abs(h.shiftB-h.shiftA-pair.interval));
        samplesByPhase[h.phase]=(samplesByPhase[h.phase]||0)+1;
        last={seconds:(performance.now()-start)/1000,phase:h.phase,leader:h.leader,progress:h.progress,
          mix:h.mix,beatA,beatB,tempo:h.tempo,shiftA:h.shiftA,shiftB:h.shiftB};
        if(phases.at(-1)?.phase!==h.phase)phases.push(last);
        queued=Math.max(queued,t.stats.queued);
        samples++;
        previous=r;
        await new Promise(resolve=>setTimeout(resolve,40));
      }while(performance.now()-start<22000);
      const seconds=(performance.now()-start)/1000,stats=t.stats;
      t.pause();
      const {starts,...tiles}=window.tileAudit;
      // Both decks must agree on every submission. The last scheduled
      // tile can reach end-of-file before the lookahead window does.
      tiles.count=starts.length;
      tiles.gaps=0;
      // Timbre submits one aligned stereo difference stem per deck.
      const width=mleko.plan.stems ? 16 : mleko.plan.timbre ? 4 : 2;
      tiles.stems=width;
      for(let i=0;i<starts.length;i+=width){
        const x=starts[i],group=starts.slice(i,i+width),prev=starts[i-width];
        if(group.length!==width || group.some(y=>x.when!==y.when || x.duration!==y.duration) ||
           prev&&Math.abs(prev.when+prev.duration-x.when)>1e-8)tiles.gaps++;
      }
      return {seconds,samples,pair,phases,last,samplesByPhase,unlocked,wrong,backwards,
        maxGridPhaseError:discrepancy,maxTempoDifference:tempo,maxIntervalError,maxBufferedRows:queued,stats,tiles};
    }""")
    data.update(chromium=browser.version, errors=errors)

print(json.dumps(data, indent=2))
assert not errors and data['seconds'] >= 22 and data['samples'] > 50
assert data['unlocked'] == data['backwards'] == data['wrong'] == 0
assert [(r['phase'], r['leader']) for r in data['phases']] == [
    ('waiting', 0), ('mixing', 0), ('landed', 1)
]
assert data['pair']['kind'] == 'drop' and not data['pair']['manual']
assert (data['pair']['leader'], data['pair']['follower']) == (31, 44)
assert data['phases'][0]['mix'] == 0 and data['last']['mix'] == 1
assert data['last']['progress'] == 1 and data['last']['shiftB'] == 0
assert data['maxGridPhaseError'] < 1e-6 and data['maxTempoDifference'] < 1e-5
assert data['maxIntervalError'] < 1e-7
assert data['maxBufferedRows'] < 180 and data['stats']['misses'] == 0
tiles = data['tiles']
assert tiles['stems'] == (16 if variant=='Stems' else 4 if variant=='Timbre' else 2)
assert tiles['seconds'] >= 44 and not tiles['gaps'] and not tiles['trimmed'] and not tiles['rateChanges']
if variant in ('Stems','Timbre'):
    assert all(s['frames'] and s['active'] and s['peak']>0 for s in tiles['pcm']), tiles
path = root / ('evidence/'+variant.lower()+'-soak.json')
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(data, indent=2, allow_nan=False) + '\n')
