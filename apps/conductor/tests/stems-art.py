"""Render every motion with the same source signal and inspect the pixels."""
from pathlib import Path
import json,shutil
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
src=(root/'dist/Carbon-Stems.html').read_text()
src=src.replace('await Promise.all([load(0),load(1)]);','''
window.probe=function(width){
  const canvas=document.createElement('canvas');
  canvas.style.cssText='width:'+width+'px;height:380px';
  document.body.appendChild(canvas);
  const plot=createCarbonArt(canvas,keyName);
  plot.resize();
  const context=canvas.getContext('2d');
  const levels=[.8,.7,.8,.8,.8,.8,.8,.8];
  const deck={beat:5.8,energy:.5,bass:.4,air:.7,hit:.2,playing:true};
  const frame={a:deck,b:deck,mix:.5,scatter:.4,pull:.2,flash:0,duckA:0,duckB:0};
  function render(index,motion,depth,mute=false){
    // Force all other layers to none so differences come only from
    // the selected stem. Compile the source used to select the effect.
    let code=source.replace(/motion: [a-z]+/g,'motion: none');
    code=carbonSyntax(code).setStem(index,{motion,depth,mute});
    const checked=engine.carbon.check(code);
    if(!checked.ok)throw Error(checked.message);
    const stems=engine.carbon.stemFrame(levels,checked);
    plot.draw({...frame,stems},plan.decks.map(d=>d.ink),checked.stems,stemInk);
    return context.getImageData(0,0,canvas.width,canvas.height).data;
  }
  function changed(a,b){
    let n=0;
    for(let j=0;j<a.length;j+=4)
      if(Math.abs(a[j]-b[j])+Math.abs(a[j+1]-b[j+1])+Math.abs(a[j+2]-b[j+2])>5)n++;
    return n;
  }
  const off=render(0,'none',1);
  const samples=[];
  for(const i of [0,7]){
    const options=['veil','sparks','rings','threads'];
    const shots=options.map(m=>render(i,m,1));
    options.forEach((m,k)=>{
      const full=shots[k];
      samples.push({index:i,motion:m,pixels:changed(full,off),
        switched:changed(full,shots[(k+1)%4]),dim:changed(full,render(i,m,.2)),
        muted:changed(off,render(i,m,1,true)),zero:changed(off,render(i,m,0))});
    });
  }
  canvas.remove();
  return samples;
};
''')
errors=[]
with sync_playwright() as pw,pw.chromium.launch(
    executable_path=shutil.which('chromium'),args=['--mute-audio']
) as browser:
    p=browser.new_page(offline=True)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_content(src)
    p.wait_for_function('()=>!!window.probe')
    data={str(w):p.evaluate('w=>probe(w)',w) for w in (390,1200)}
    for samples in data.values():
        for s in samples:
            assert min(s['pixels'],s['dim'],s['switched'])>50,s
            assert s['muted']==0 and s['zero']==0,s
    assert not errors,errors
    (root/'evidence/stems-art.json').write_text(json.dumps(data,indent=2)+'\n')
    print('All four effects respond to the score at phone and desktop sizes on either deck.')
