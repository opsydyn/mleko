"""Use the shipped player to measure actual RGB output and the handoff clock."""
import hashlib
import json
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
out=root/'evidence'
html=(root/'dist/Carbon-Stage.html').read_bytes()
report=dict(playerSHA256=hashlib.sha256(html).hexdigest(),errors=[],requests=[])
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    report['chromium']=browser.version
    page=browser.new_page(offline=True,viewport=dict(width=1280,height=800))
    page.on('pageerror',lambda e:report['errors'].append(str(e.stack or e)))
    page.on('request',lambda req:report['requests'].append(req.url[:80]) if req.url.startswith('http') else None)
    js,wait=page.evaluate,page.wait_for_function
    page.set_content(html.decode())
    wait("()=>window.mleko?.stage?.last && !mleko.busy && mleko.deck(1)?.separated && document.querySelector('#stageMonitor')",timeout=60000)
    # Set a known DC source and test every target via the editor. Wait for
    # the exact newly checked frame before comparing actual RGB bytes.
    js("""()=>{mix.value=1000;mix.dispatchEvent(new Event('input'))}""")
    page.click('[data-stage-key=patch] button')
    wait("mleko.stage.last.preview && carbon.parentElement.id==='stageMonitor'")
    report['pixelChecks']=js(r"""async ()=>{
      const live=mleko.source,token=document.querySelector('#ce-code');
      const core=mleko.engine.carbon,stage=mleko.stage;
      const c=carbon.getContext('2d');
      const frame=()=>new Promise(done=>requestAnimationFrame(done));
      const fetchPixels=async (target,value)=>{
        const n=stage.draws;
        token.value=live.replace(/^ +project\(.*\)\n/gm,'').replace(/  }\n}\s*$/,
          '    project('+target+', by: mix.position, depth: '+value+')\n  }\n}\n');
        token.dispatchEvent(new Event('input'));
        for(let i=0;i<60 && (stage.draws<=n||stage.last.params[target]!==value);i++)await frame();
        if(stage.last.params[target]!==value||Object.keys(stage.last.params).length!==1)throw Error('Wrong patch '+target);
        return c.getImageData(0,0,carbon.width,carbon.height).data;
      };
      const results={};
      for(const key of core.projectionTargets){
        const a=await fetchPixels(key,0), b=await fetchPixels(key,1);
        let changed=0,peak=0;
        for(let i=0;i<a.length;i+=4){
          const diff=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
          if(diff>1)changed++;
          peak=Math.max(peak,diff);
        }
        results[key]={changed,peak};
        if(changed<20||peak<4)throw Error(key+' only changed '+changed+' pixels');
      }
      if(mleko.source!==live)throw Error('Preview changed playing plan');
      return results;
    }""")
    print('Rendered targets',report['pixelChecks'],flush=True)
    page.keyboard.press('Escape')
    wait('!studio.open')
    def apply(path):
        page.click('#edit')
        page.fill('#ce-code',(root/path).read_text())
        page.click('#ce-apply')
        wait('!studio.open')
    # Return to the automatic mix after the calibrated DC input.
    js("document.querySelector('#auto').click()")
    apply('StageRelay.mleko')
    assert js('mleko.plan.relay.length===4 && !mleko.plan.counterpoint.enabled')
    assert js('mleko.transport.play()')
    wait('mleko.stage.last.visual.beat>1')
    js("""()=>{
      const s=mleko.stage;
      const sources=['progress','drums','harmony','vocals','bass'].map(k=>'handoff.'+k);
      const range=Object.fromEntries(sources.map(k=>[k,[1,0]]));
      const start=performance.now(),initial=s.draws;
      window.seen={range,forms:[],phases:[],sections:[],rows:0,maxFlight:0,errors:0};
      let prev=0;
      function observe(){
        if(seen.done)return;
        if(s.draws!==prev){
          const {values,params,visual}=s.last;
          for(const k of sources){
            range[k][0]=Math.min(range[k][0],values[k]);range[k][1]=Math.max(range[k][1],values[k]);
          }
          for(const {target,by,depth} of mleko.plan.projections)
            if(!(Math.abs(params[target]-values[by]*depth)<1e-8))seen.errors++;
          for(const k of [visual.from,visual.to])if(!seen.forms.includes(k))seen.forms.push(k);
          if(seen.sections.at(-1)!==visual.section)seen.sections.push(visual.section);
          if(seen.phases.at(-1)!==visual.kind)seen.phases.push(visual.kind);
          seen.rows++;prev=s.draws;
          seen.maxFlight=Math.max(seen.maxFlight,visual.flight);
          if(values['handoff.progress']>=1 && visual.leader===1){
            seen.done=true;seen.draws=s.draws-initial;seen.ms=performance.now()-start;return;
          }
        }
        requestAnimationFrame(observe);
      }
      observe();
    }""")
    wait("mleko.stage.last.values['handoff.progress']>0.15",timeout=24000)
    page.click('[data-stage-key=expand] button')
    page.mouse.move(2,2)
    wait('mleko.stage.expanded && carbon.width===innerWidth')
    page.wait_for_timeout(2400)
    page.screenshot(path=out/'ConductorStageExpanded.png')
    wait('window.seen.done',timeout=22000)
    report['handoff']=handoff=js('window.seen')
    report['audio']=js('mleko.transport.stats')
    print('Relay',handoff,'Transport',report['audio'],flush=True)
    assert handoff['rows']>20 and handoff['errors']==0
    for k,(low,high) in handoff['range'].items():assert low<.05 and high>.999,(k,low,high)
    assert report['audio']['misses']==report['audio']['lateStarts']==0
    page.keyboard.press('f')
    wait('!mleko.stage.expanded')
    js('mleko.transport.pause()')
    # The Stage kit can still read an unpatched prior-generation .mleko.
    apply('Take.mleko')
    wait("stageCaption.innerText.startsWith('0 ')")
    assert not js('mleko.plan.projections') and js('mleko.stage.last.params')=={}
    report['legacyTake']=True
    assert not report['errors'] and not report['requests'],report
    (out/'conductor-stage-visuals.json').write_text(json.dumps(report,indent=2)+'\n')
