"""Play the standalone Conductor score in muted Chromium for 20 seconds."""
import json
from pathlib import Path
import shutil
import sys

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
errors = []
cold = '--cold' in sys.argv
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True, viewport={'width': 1440, 'height': 900})
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url[:80]))
    html=(root / 'dist/Carbon-Conductor.html').read_text()
    if cold:
        # Force the second deck's first block to take longer than the
        # normal 110 ms launch margin. Do not alter the audio clock.
        target='const pcm=d.stretch.render('
        assert html.count(target)==1
        html=html.replace(target, """
        if(i===1 && !window.slowStart){
          const now=performance.now();
          while(performance.now()-now<240){}
          window.slowStart=performance.now()-now;
        }
        """+target)
    page.set_content(html)
    page.wait_for_function('()=>window.mleko && !mleko.busy && mleko.deck(0)?.separated && mleko.deck(1)?.separated')
    assert page.evaluate('mleko.source') == (root / 'Conductor.mleko').read_text()
    page.evaluate("""()=>{
      const t=mleko.transport,{master,cycle,conduct,counterpoint}=mleko.plan;
      const {every,fade}=conduct, grids=[0,1].map(d=>mleko.deck(d).grid);
      const sections=['flow','buildup','breakdown','drop'];
      const audit=window.audit={
        samples:0,unlocked:0,maxSceneError:0,maxGridPhaseError:0,maxTempoDifference:0,
        maxWeightError:0,maxGainError:0,maxLightError:0,maxBufferedRows:0,
        observedSections:[],decisions:[],subframeChecks:0,queuedRows:0,switches:0,fadeRows:0,every,fade,
        tiles:{starts:0,groups:0,trimmed:0,gaps:0,invalid:0,firstMarginMs:1e6,minMarginMs:1e6,peaks:Array(16).fill(0)}
      };
      const same=(a,b)=>a.every((x,i)=>x===b[i]);
      const checked=a=>a.length===4 && a.every(x=>Number.isInteger(x)&&x>=0&&x<=3);
      // Verify the audible routing from the source ids, independently
      // of the weights returned by the WASM arrangement evaluator.
      function weights(from,to,p){
        const angles=[0,Math.PI/2,Math.PI/4];
        const result=[];
        for(let k=0;k<4;k++){
          const a=angles[from[k]],b=angles[to[k]];
          const turn=(a??b??0)*(1-p)+(b??a??0)*p;
          const r=a==null?(b==null?0:Math.sin(p*Math.PI/2)):b==null?Math.cos(p*Math.PI/2):1;
          result[k]=r*Math.cos(turn);
          result[k+4]=r*Math.sin(turn);
        }
        return result;
      }
      function inspect(row,queued,when){
        const frame=mleko.snapshot(row),{scene,gains,lights,levels,conductor:c}=frame.stems;
        const beats=[grids[0].beatAt(row.timeA),grids[1].beatAt(row.timeB)];
        if(row.reason!=='locked'||!row.playA||!row.playB)audit.unlocked++;
        if(!scene||!c||![...beats,row.shift,...gains,...lights,...levels,...scene.weights,
              c.at,c.focus,c.confidence].every(Number.isFinite)||
            !sections.includes(c.section)||![0,1].includes(c.focus)||!checked(c.sources)||!checked(c.from))
          throw Error('Missing or invalid Conductor frame');
        const beat=beats[master],phase=beat-cycle*Math.floor(beat/cycle);
        const at=every*Math.max(0,Math.floor((beat+1e-8)/every));
        if(c.at!==at||frame.mix!==.5)throw Error('Wrong anchor or deck balance at beat '+beat);
        const rule=conduct.rules.find(r=>r.section===c.section);
        if(c.section!=='flow' && c.confidence<conduct.confidence)throw Error('Weak section selected');
        for(const [k,code] of rule.sources.entries()){
          const expected=[0,1,2,3,null,c.focus,1-c.focus,counterpoint.scenes[c.index].sources[k]][code];
          if(expected!=null && c.sources[k]!==expected)throw Error('Rule ignored at '+beat);
        }
        const u=fade?Math.max(0,Math.min(1,(beat-at)/fade)):1,p=u*u*(3-2*u);
        const expected=weights(c.from,c.sources,p),stems=mleko.plan.stems;
        const base=expected.map((w,i)=>w*stems[i].gain);
        for(const [i,s] of stems.entries()){
          const g=base[i]*(s.by<0?1:1-s.duck*levels[s.by]*base[s.by]);
          audit.maxWeightError=Math.max(audit.maxWeightError,Math.abs(scene.weights[i]-expected[i]));
          audit.maxGainError=Math.max(audit.maxGainError,Math.abs(gains[i]-g));
          audit.maxLightError=Math.max(audit.maxLightError,Math.abs(lights[i]-g*levels[i]*s.depth));
        }
        audit.maxSceneError=Math.max(audit.maxSceneError,Math.abs(phase-frame.cycleBeat),
          Math.abs(phase-scene.beat),Math.abs(scene.progress-p));
        audit.maxGridPhaseError=Math.max(audit.maxGridPhaseError,Math.abs(beats[1]-beats[0]-row.shift));
        audit.maxTempoDifference=Math.max(audit.maxTempoDifference,Math.abs(frame.a.bpm-frame.b.bpm));
        if(queued){
          audit.queuedRows++;
          const prev=audit.decisions.at(-1);
          if(!prev||prev.at!==c.at){
            if(prev){
              if(c.at!==prev.at+every)throw Error('Skipped anchor '+c.at);
              if(!same(c.from,prev.sources))throw Error('Wrong incoming sources at '+c.at);
              if(!same(c.sources,c.from))audit.switches++;
            }
            // Check the first display instant just before this sample.
            // Reconstructing from a stale shift after a phrase cut can
            // select the wrong deck even with both clocks in perfect phase.
            if(prev){
              const early=mleko.snapshot(t.rowAt(when-1e-6)).stems.conductor;
              if(early.at===at){
                if(early.focus!==c.focus || early.section!==c.section ||
                   !same(early.sources,c.sources) || !same(early.from,c.from) ||
                   early.evidence.some((e,i)=>!same(e.levels,c.evidence[i].levels)))
                  throw Error('Subframe decision mismatch at '+at);
                audit.subframeChecks++;
              }
            }
            // Compare the selected section to each source marker at
            // the actual beat on that recording, including phrase jumps.
            const sourceBeats=beats.map(b=>Math.round(b-beat)+at);
            const markers=grids.map((g,i)=>g.markers.findLast(m=>m.beat<=sourceBeats[i]));
            const candidate=markers.map((m,i)=>{
              if(!m || (m.end!=null && grids[i].secondsAt(sourceBeats[i])>=m.end))return 'flow';
              return m.kind;
            });
            if(c.evidence.some((e,i)=>e.section!==candidate[i]))throw Error('Wrong source section at '+at);
            const eligible=markers.map((m,i)=>m?.confidence>=conduct.confidence?candidate[i]:'flow');
            const priority=name=>conduct.rules.find(r=>r.section===name).priority;
            if(eligible[c.focus]!==c.section || eligible.some(name=>priority(name)>priority(c.section)))
              throw Error('Wrong section priority at '+at);
            audit.decisions.push({at:c.at,firstGridSample:beat,sourceBeats,candidate,focus:c.focus,section:c.section,
              confidence:c.confidence,from:c.from,sources:c.sources,fadeRows:0});
          }else if(prev.focus!==c.focus||prev.section!==c.section||
              !same(c.sources,prev.sources)||!same(c.from,prev.from))throw Error('Unscheduled change at '+beat);
          if(p>0 && p<1){
            audit.decisions.at(-1).fadeRows++;
            if(!same(c.from,c.sources))audit.fadeRows++;
          }
          return;
        }
        if(audit.observedSections.at(-1)!==c.section)audit.observedSections.push(c.section);
        const queuedDecision=audit.decisions.find(d=>d.at===at);
        if(!queuedDecision||queuedDecision.section!==c.section||queuedDecision.focus!==c.focus||
            !same(queuedDecision.sources,c.sources))throw Error('Display disagreed with scheduled choice at '+beat);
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
          for(let k=0;k<16;k++)inspect(t.rowAt(when+k/100),true,when+k/100);
        }else if(when!==last)tiles.gaps++;
        let peak=0;
        for(let lane=0;lane<2;lane++){
          const x=buffer.getChannelData(lane);
          for(let j=0;j<x.length;j++)peak=Math.max(peak,Math.abs(x[j]));
        }
        if(!Number.isFinite(peak))throw Error('Non-finite PCM');
        tiles.peaks[i]=Math.max(tiles.peaks[i],peak);
        const margin=(when-this.context.currentTime)*1000;
        if(tiles.groups===1)tiles.firstMarginMs=Math.min(margin,tiles.firstMarginMs);
        tiles.minMarginMs=Math.min(margin,tiles.minMarginMs);
        return start.call(this,when,offset,...args);
      };
      window.sampleNow=()=>inspect(t.rowAt(),false);
    }""")
    page.click('[data-action="together"] button')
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
    report.update(chromium=browser.version, errors=errors, extraStartupMs=page.evaluate('window.slowStart||0'))
print(json.dumps(report, indent=2))
assert not errors and report['seconds'] >= 20 and report['samples'] > 50
assert report['unlocked'] == 0 and report['maxBufferedRows'] < 180
assert report['stats']['misses'] == 0
assert report['maxSceneError'] < 1e-7 and report['maxGridPhaseError'] < 1e-6
assert report['maxTempoDifference'] < 1e-5
assert max(report['maxWeightError'], report['maxGainError'], report['maxLightError']) < 1e-7
assert report['switches'] >= 4 and report['fadeRows'] > 50
decisions = report['decisions']
assert len(decisions) >= 20
assert len({d['focus'] for d in decisions}) == 2
assert {d['section'] for d in decisions} == {'flow','buildup','drop','breakdown'}
assert report['subframeChecks'] >= len(decisions)-2
assert len({tuple(d['sources']) for d in decisions}) >= 4
# Skip the pickup. A scheduled change must land within one 100 Hz step
# of its target at the bundled leader's peak tempo.
for decision in decisions[1:]:
    assert 0 <= decision['firstGridSample'] - decision['at'] < .025, decision
assert all(d['fadeRows'] > 15 for d in decisions[1:-1])
tiles = report['tiles']
assert report['queuedRows'] == tiles['starts']
assert tiles['groups'] >= 125 and tiles['starts'] == 16*tiles['groups'] == report['stats']['rendered']
assert tiles['trimmed'] == tiles['gaps'] == tiles['invalid'] == 0
assert min(tiles['peaks']) > 0
assert tiles['minMarginMs']>0,tiles
if cold: assert report['extraStartupMs']>=240
path = root / ('evidence/conductor-cold.json' if cold else 'evidence/conductor-soak.json')
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
