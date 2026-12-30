"""Isolate Counterpoint strands from the existing deck art in the offline build."""
import json
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html = (root / 'dist/Carbon-Counterpoint.html').read_text()
start = 'await Promise.all([load(0),load(1)]);'
assert html.count(start) == 1
probe = r'''
window.probe = width => {
  const canvas=document.createElement('canvas');
  canvas.style.cssText='position:absolute;width:'+width+'px;height:380px';
  document.body.appendChild(canvas);
  const plot=createCarbonArt(canvas,keyName), ctx=canvas.getContext('2d');
  plot.resize();
  if(canvas.width!==width)throw Error('Unexpected canvas size');
  const inks=plan.decks.map(d=>d.ink), roles=['vocals','drums','bass','harmony'];
  function check(text){
    const p=engine.carbon.check(text);
    if(!p.ok)throw Error(p.message);
    return p;
  }
  const routes=['dawn','dusk','both','rest'].map(name=>check(source.replace(/scene\(0beat.*\)/,
    'scene(0beat, fade: 0.5beat, '+roles.map(role=>role+': '+name).join(', ')+')')));
  const off=check(source.replace('counterpoint(enabled: true)','counterpoint(enabled: false)'));
  const dark=check(source.replace(/motion: \w+, depth: [\d.]+/g,'motion: veil, depth: 0'));
  const none=check(source.replace(/motion: \w+/g,'motion: none'));
  const muted=check(source.replaceAll('mute: false','mute: true'));
  const levels=Array(8).fill(.9);
  function render(p,signals=levels,beat=.625,paired=true,gain=.92){
    const a={beat,energy:.5,bass:.4,air:.7,hit:.2,playing:true}, b={...a,beat:beat+4};
    const stems=p && engine.carbon.stemFrame(signals,p,beat,paired);
    // Omit per-deck motion settings so only the new weave can change pixels.
    plot.draw({a,b,stems,mix:.5,gainA:gain,gainB:gain,pull:.2,scatter:.4,flash:0,duckA:0,duckB:0},
      inks,null,stemInk);
    return ctx.getImageData(0,0,width,canvas.height).data;
  }
  function diff(a,b,threshold=0){
    const count={left:0,centre:0,right:0};
    for(let i=0;i<a.length;i+=4){
      const delta=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
      if(delta<=threshold)continue;
      const x=(i/4)%width;
      count[x<.4*width?'left':x>=.6*width?'right':'centre']++;
    }
    return count;
  }
  const blank=render(null);
  const changed=(a,b=blank)=>Object.values(diff(a,b)).reduce((x,y)=>x+y,0);
  const sides=roles.map((role,i)=>{
    const signals=levels.map((v,k)=>k%4===i?v:0);
    const [a,b,both]=routes.map(p=>diff(render(p,signals),blank,5));
    return {role,a,b,both};
  });
  // Seek away and back through a crossfade and the loop boundary.
  const beats=[.625,8.25,16.125], frames=beats.map(beat=>render(plan,levels,beat));
  const replay=[1,0,2].map(i=>changed(frames[i],render(plan,levels,beats[i])));
  const extraPixels={rest:changed(render(routes[3])),silence:changed(render(plan,levels.map(()=>0))),
    zeroDepth:changed(render(dark)),zeroGain:changed(render(plan,levels,.625,true,0)),
    muted:changed(render(muted)),motionNone:changed(render(none)),
    bypass:changed(render(off)),unpaired:changed(render(plan,levels,.625,false))};
  canvas.remove();
  return {sides,seekPixels:changed(frames[0],frames[1]),replayPixels:Math.max(...replay),extraPixels};
};
'''
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True, device_scale_factor=1)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_content(html.replace(start, probe))
    page.wait_for_function('()=>!!window.probe')
    data = {str(w): page.evaluate('w=>probe(w)', w) for w in (390, 1200)}
    assert not errors, errors
    for result in data.values():
        for row in result['sides']:
            a, b, both = (row[k] for k in ('a', 'b', 'both'))
            assert min(a['left'], b['right'], both['left'], both['right']) > 50, row
            assert a['right'] == b['left'] == 0, row
            assert min(a['centre'], b['centre'], both['centre']) > 50, row
        assert result['seekPixels'] > 100 and result['replayPixels'] == 0, result
        assert not any(result['extraPixels'].values()), result
    (root / 'evidence/counterpoint-art.json').write_text(json.dumps(data, indent=2)+'\n')
    print('All four roles weave from the selected sides at 390 and 1200 px. Replay is pixel-identical, with no marks when inactive.')
