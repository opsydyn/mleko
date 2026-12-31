"""Compare Cinema's canvas and Live's worker raster before lossy encoding."""
from pathlib import Path
import json
import shutil

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
url = 'https://live.test/raster'
source = (ROOT/'dist/Carbon-Live.html').read_text()
library = source.split('/* Begin projector library */', 1)[1].split('/* End projector library */', 1)[0]
binary = source[source.index('const binary=bytes('):source.index('const engine=await makeEngine(binary,{events:[],kicks:[]});')]
script = library + '\nconst bytes=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));\n' + binary
compare = r"""
async () => {
  const width=1920,height=1080;
  const canvases=[document.createElement('canvas'),new OffscreenCanvas(width,height)];
  const arts=await Promise.all(canvases.map(c=>createCarbonStageArt(c,binary)));
  for(const v of arts)v.resize({width,height});
  const out=[];
  const grid={duration:120,beatAt:t=>t,performance:[
    {kind:'buildup',time:3,end:8,confidence:1},
    {kind:'drop',time:8,end:24,confidence:1},
    {kind:'breakdown',time:24,end:32,confidence:1}
  ]};
  for(const beat of [0,4.125,8.5,9.25,11.5,15.9,17,18,25.5,31.75,39,54.3,64,112.5]){
    const a={playing:true,beat,bass:.8,hit:.42,energy:.6,air:.65};
    const b={...a,bass:.3,hit:.7,energy:.4,air:.3};
    const params={'ring.morph':(beat%12)/12,'backdrop.q13':(beat%19)/19};
    for(const art of arts)art.draw({a,b,mix:.35},params,false,{grid});
    if(JSON.stringify(arts[0].last)!==JSON.stringify(arts[1].last))throw Error('Different scene');
    const [reference,live]=canvases.map((c,j)=>arts[j].surface??c.getContext('2d').getImageData(0,0,width,height).data);
    let total=0,squared=0,bright=0,peak=0;
    for(let i=0;i<live.length;i++){
      if(i%4===3)continue;
      const err=Math.abs(live[i]-reference[i]);
      total+=err;squared+=err*err;peak=Math.max(peak,err);
      bright+=err>16;
    }
    const n=width*height*3;
    const {kind,from,to,flight,count}=arts[0].last;
    out.push({beat,kind,from,to,flight,count,mae:total/n,psnr:10*Math.log10(255*255*n/squared),
      above16:bright/n,peak});
  }
  return out;
}
"""
with sync_playwright() as pw, pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    page = browser.new_page(offline=True)
    page.route(url,lambda route:route.fulfill(body='<html></html>',content_type='text/html'))
    page.goto(url)
    page.add_script_tag(content=script)
    rows = page.evaluate(compare)
    print(json.dumps(rows,indent=2))
    assert any(r['flight']>0 and r['count']==96 for r in rows)
    assert max(r['mae'] for r in rows) < 2
    assert min(r['psnr'] for r in rows) >= 35
    (ROOT/'evidence').mkdir(exist_ok=True)
    (ROOT/'evidence/live-raster.json').write_text(json.dumps(rows,indent=2)+'\n')
