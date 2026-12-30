"""Play the standalone Counterpoint score in muted Chromium for 20 seconds."""
import json
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True, viewport={'width': 1440, 'height': 900})
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url[:80]))
    page.set_content((root / 'dist/Carbon-Counterpoint.html').read_text())
    page.wait_for_function('()=>window.mleko && !mleko.busy && mleko.deck(0)?.separated && mleko.deck(1)?.separated')
    assert page.evaluate('mleko.source') == (root / 'Counterpoint.mleko').read_text()
    page.evaluate("""()=>{
      const t=mleko.transport, {master,cycle,counterpoint}=mleko.plan;
      const grids=[0,1].map(d=>mleko.deck(d).grid);
      const scenes=counterpoint.scenes;
      const audit=window.audit={
        samples:0,unlocked:0,maxSceneError:0,maxGridPhaseError:0,maxTempoDifference:0,
        observedScenes:[],queuedTransitions:[],fadeRows:scenes.map(()=>0),maxBufferedRows:0,
        tiles:{starts:0,groups:0,trimmed:0,gaps:0,invalid:0,peaks:Array(16).fill(0)}
      };
      function inspect(row,queued){
        const frame=mleko.snapshot(row),{scene,gains,lights}=frame.stems;
        const beats=[grids[0].beatAt(row.timeA),grids[1].beatAt(row.timeB)];
        if(row.reason!=='locked'||!row.playA||!row.playB)audit.unlocked++;
        if(!scene||![...beats,row.shift,...gains,...lights,...scene.weights].every(Number.isFinite))
          throw Error('Missing or invalid Counterpoint frame');
        const beat=beats[master],phase=beat-cycle*Math.floor(beat/cycle);
        const index=scenes.findLastIndex(s=>s.beat<=phase),key=scenes[index];
        const u=key.fade?Math.min(1,(phase-key.beat)/key.fade):1;
        if(scene.index!==index || scene.previous!==(index+scenes.length-1)%scenes.length || frame.mix!==.5)
          throw Error('Wrong scene or deck balance at beat '+beat);
        audit.maxSceneError=Math.max(audit.maxSceneError,Math.abs(phase-scene.beat),
          Math.abs(phase-frame.cycleBeat),Math.abs(scene.progress-u*u*(3-2*u)));
        audit.maxGridPhaseError=Math.max(audit.maxGridPhaseError,Math.abs(beats[1]-beats[0]-row.shift));
        audit.maxTempoDifference=Math.max(audit.maxTempoDifference,Math.abs(frame.a.bpm-frame.b.bpm));
        if(queued){
          if(u>0 && u<1)audit.fadeRows[index]++;
          if(audit.queuedTransitions.at(-1)?.index!==index)
            audit.queuedTransitions.push({index,scoreBeat:cycle*Math.floor(beat/cycle)+key.beat,firstGridSample:beat});
          return;
        }
        if(audit.observedScenes.at(-1)!==index)audit.observedScenes.push(index);
        audit.samples++;
        audit.maxBufferedRows=Math.max(audit.maxBufferedRows,t.stats.queued);
      }
      // Inspect the transport's 100 Hz grid inside each scheduled block.
      // A 40 ms display poll can miss individual automation rows.
      const tiles=audit.tiles, proto=AudioBufferSourceNode.prototype, start=proto.start;
      let last;
      proto.start=function(when,offset=0,...args){
        const buffer=this.buffer,i=tiles.starts++%16;
        if(offset>0)tiles.trimmed++;
        if(buffer.sampleRate!==48000 || buffer.length!==7680 || buffer.numberOfChannels!==2 ||
           this.playbackRate.value!==1 || this.detune.value!==0)tiles.invalid++;
        if(i===0){
          if(last!==undefined && Math.abs(when-last-.16)>1e-8)tiles.gaps++;
          last=when;
          tiles.groups++;
          for(let k=0;k<16;k++)inspect(t.rowAt(when+k/100),true);
        }else if(when!==last)tiles.gaps++;
        let peak=0;
        for(let lane=0;lane<2;lane++){
          const x=buffer.getChannelData(lane);
          for(let j=0;j<x.length;j++)peak=Math.max(peak,Math.abs(x[j]));
        }
        if(!Number.isFinite(peak))throw Error('Non-finite PCM');
        tiles.peaks[i]=Math.max(tiles.peaks[i],peak);
        return start.call(this,when,offset,...args);
      };
      window.sampleNow=()=>inspect(t.rowAt(),false);
    }""")
    page.click('#together')
    page.wait_for_function('()=>mleko.transport.rowAt().playA && mleko.transport.rowAt().playB')
    report = page.evaluate("""async()=>{
      const t=mleko.transport, start=performance.now();
      do{
        sampleNow();
        await new Promise(resolve=>setTimeout(resolve,40));
      }while(performance.now()-start<20000);
      const seconds=(performance.now()-start)/1000,stats=t.stats;
      t.pause();
      return {seconds,...audit,stats};
    }""")
    report.update(chromium=browser.version, errors=errors)
print(json.dumps(report, indent=2))
assert not errors and report['seconds'] >= 20 and report['samples'] > 50
assert report['unlocked'] == 0 and report['maxBufferedRows'] < 180
assert report['stats']['misses'] == 0
assert report['maxSceneError'] < 1e-7 and report['maxGridPhaseError'] < 1e-6
assert report['maxTempoDifference'] < 1e-5
assert len(report['fadeRows']) == 4 and min(report['fadeRows']) > 35
events = report['observedScenes']
assert sum(a == 3 and b == 0 for a, b in zip(events, events[1:])) >= 2
assert all(b == (a+1) % 4 for a, b in zip(events, events[1:]))
# Skip the initial pickup. A scheduled change must land within one
# automation step of its target at the bundled leader's peak tempo.
for change in report['queuedTransitions'][1:]:
    assert 0 <= change['firstGridSample'] - change['scoreBeat'] < .025, change
tiles = report['tiles']
assert tiles['groups'] >= 125 and tiles['starts'] == 16*tiles['groups'] == report['stats']['rendered']
assert tiles['trimmed'] == tiles['gaps'] == tiles['invalid'] == 0
assert min(tiles['peaks']) > 0
path = root / 'evidence/counterpoint-soak.json'
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
