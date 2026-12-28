"""Exercise the delivered offline lab and remeasure its actual float buffers."""
import json
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
data = json.loads((evidence / 'stems-dsp.json').read_text())
errors, sizes = [], []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    p = browser.new_page(offline=True, viewport={'width': 1320, 'height': 1050})
    p.on('pageerror', lambda e: errors.append(str(e.stack or e)))
    p.on('request', lambda r: errors.append(r.url[:150]) if not r.url.startswith('blob:') else None)
    p.set_default_timeout(8000)
    js, wait, click = p.evaluate, p.wait_for_function, p.click
    js("""()=>{
      const proto=AudioBufferSourceNode.prototype;
      const start=proto.start,connect=proto.connect;
      window.starts=[];window.edges=[];
      proto.connect=function(node,...args){
        this.meter=node.gain;
        return connect.call(this,node,...args);
      };
      proto.start=function(at,off,...args){
        (this.meter?starts:edges).push({at,off,buffer:this.buffer,meter:this.meter,context:this.context});
        return start.call(this,at,off,...args);
      };
    }""")
    p.set_content((root/'dist/Stems-Report.html').read_text())
    assert not errors, errors
    click('#play')
    wait('()=>Number(seek.value)>.1')
    p.mouse.move(2, 2)
    p.screenshot(path=str(evidence/'StemsReport.png'), full_page=True)
    assert js('starts.length===18 && starts.every(s=>s.at===starts[0].at && s.off===0)')
    assert js("""()=>{const e=edges[0],x=e.buffer.getChannelData(0);
      return edges.length===1 && e.at===starts[0].at && x[0]===0 && x[240]===1 && x.at(-1)===0;
    }""")
    # Compute the numerical errors independently using the actual source nodes.
    checks=js("""()=>{
      return [0,9].map(base=>{
        const mix=starts[base].buffer;
        const tests=[0,1,2,3].map(()=>({power:0,noise:0}));
        let peak=0;
        for(let c=0;c<mix.numberOfChannels;c++){
          const samples=starts.slice(base,base+9).map(s=>s.buffer.getChannelData(c));
          for(let i=0;i<mix.length;i++){
            let sum=0;
            for(let j=0;j<4;j++){
              const v=samples[j+1][i],w=samples[j+5][i];
              tests[j].power+=v*v;
              tests[j].noise+=(v-w)**2;
              sum+=w;
            }
            peak=Math.max(peak,Math.abs(samples[0][i]-sum));
          }
        }
        return {rate:mix.sampleRate,frames:mix.length,peak,
          db:tests.map(t=>10*Math.log10(t.power/t.noise))};
      });
    }""")
    for base, mode in [(0,'stereo'),(9,'mono')]:
        measured = checks[base//9]
        assert measured['rate'] == data['rate'] == 48000
        assert measured['frames'] == data['frames']
        assert measured['peak'] == data[mode]['peakError'] < 1e-6
        click('#'+mode)
        for i, item in enumerate(data[mode]['roles']):
            assert abs(measured['db'][i]-item['outputDb']) < 1e-10
            assert p.inner_text('#output'+str(i)).replace('−','-') == format(item['outputDb'],'.1f')
            click('#role'+str(i))
            for k in range(4):
                p.keyboard.press(str(k+1))
                assert p.get_attribute('#mode'+str(k),'aria-pressed') == 'true'
                # Error plays estimate minus reference. The other modes
                # select just one of the 18 synchronized source buffers.
                target = [0]*18
                target[base+[0,i+1,i+5,i+5][k]] = 1
                if k == 3:
                    target[base+i+1] = -1
                wait('t=>starts.length===18 && starts.every((s,j)=>Math.abs(s.meter.value-t[j])<.001)',arg=target)
    click('#read2')
    assert p.get_attribute('#mode2','aria-pressed') == p.get_attribute('#role2','aria-pressed') == 'true'
    wait('()=>starts[0].context.currentTime>starts[0].at+starts[0].buffer.duration')
    assert js('starts.length===18 && play.getAttribute("aria-pressed")==="true"')
    click('#play')
    click('#loop')
    js("()=>{seek.value=seek.max-.16;seek.dispatchEvent(new Event('input'));}")
    click('#play')
    wait("()=>play.getAttribute('aria-pressed')==='false' && Number(seek.value)===0")
    with p.expect_download() as exported:
        click('#save')
    assert json.loads(exported.value.path().read_text()) == data
    click('details summary')
    for width in (320,375,390,550,600,761,768,960,1320):
        p.set_viewport_size(dict(width=width,height=790))
        p.wait_for_timeout(65)
        assert js('document.documentElement.scrollWidth<=innerWidth'), width
        assert js("""()=>Array.from(document.querySelectorAll('button')).every(b=>
          b.scrollWidth<=b.clientWidth+1 && b.getBoundingClientRect().right<=innerWidth)"""), width
        sizes.append(width)
    assert not errors,errors
    print('Listening lab verified',browser.version,checks,sizes)
