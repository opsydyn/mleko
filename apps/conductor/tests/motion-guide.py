"""Verify keyboard navigation, decoded screenshots and differences in the 3D viewport."""
from pathlib import Path
import json
import shutil
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
errors=[]
with sync_playwright() as pw,pw.chromium.launch(
    executable_path=shutil.which("chromium"),args=['--mute-audio']) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1380,height=900))
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.set_content((root/'dist/Orbit-Guide.html').read_text())
    p.wait_for_function('()=>document.images.length>=9&&[...document.images].every(i=>i.complete&&i.naturalWidth)')
    labels=['Morph','Abstraction','Swarm','Stage','Return','Iris','Grid','Source','Mobile']
    if json.loads((root/'evidence/motion.json').read_text()).get('shorterIntro'):
        labels.insert(6,'New intro')
    for label in labels:
        expect(p.locator('[aria-pressed=true]')).to_have_text(label)
        expect(p.locator('article:visible')).to_have_count(1)
        p.keyboard.press('ArrowRight')
    p.get_by_role('button',name='Stage',exact=True).click()
    expect(p.locator('article:visible h2')).to_have_text('The same instant on stage')
    p.keyboard.press('ArrowLeft')
    expect(p.locator('article:visible h2')).to_have_text('144 prisms in flight')
    # Compare only the center of the actual preview or Stage, excluding all controls.
    result=p.evaluate("""()=>{
      const W=440,H=290,canvas=document.createElement('canvas');
      canvas.width=W; canvas.height=H;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const frames=[0,1,2,3,4,5].map(i=>{
        ctx.drawImage(document.images[i], -485, -210);
        return ctx.getImageData(0,0,W,H).data;
      });
      return frames.slice(1).map((b,j)=>{
        const a=frames[j];
        let sum=0;
        for(let i=0;i<a.length;i+=4)
          for(let c=0;c<3;c++)sum+=Math.abs(a[i+c]-b[i+c]);
        return +(sum/(3*W*H)).toFixed(2);
      });
    }""")
    assert min(result)>2,result
    assert not errors,errors
    print(json.dumps(dict(slides=len(labels),pixels=440*290,
                       meanAbsRGB=dict(zip(labels[1:6],result)),browserErrors=errors),indent=2))
