"""Confirm the offline gallery and compare the stage in the two 14.32 s shots."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import json
import shutil

root = Path(__file__).resolve().parents[1]
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"), args=['--mute-audio']
) as browser:
    p = browser.new_page(offline=True, viewport=dict(width=1360, height=920))
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_content((root/'dist/Blend-Guide.html').read_text())
    p.wait_for_function('''()=>[...document.images].every(i=>i.complete && i.naturalWidth)''')
    for label in ['Buildup', 'Drop', 'Draft', 'Source', 'Mobile', 'Stage']:
        expect(p.locator('[aria-pressed=true]')).to_have_text(label)
        expect(p.locator('article:visible')).to_have_count(1)
        p.keyboard.press('ArrowRight')
    p.get_by_role('button', name='Drop').click()
    expect(p.locator('article:visible h2')).to_have_text('The applied drop')
    p.keyboard.press('ArrowLeft')
    expect(p.locator('article:visible h2')).to_have_text('The six-second key')
    result = p.evaluate("""()=>{
      const W=390,H=280, canvas=document.createElement('canvas');
      canvas.width=W; canvas.height=H;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const [a,b]=[1,2].map(i=>{
        ctx.drawImage(document.images[i], -40, -360);
        return ctx.getImageData(0,0,W,H).data;
      });
      const red=[],green=[];
      let sum=0;
      for(let i=0;i<a.length;i+=4){
        for(let c=0;c<3;c++)sum+=Math.abs(a[i+c]-b[i+c]);
        red.push(a[i]-a[i+1]);
        green.push(b[i+1]-b[i]);
      }
      const avg=v=>+(v.reduce((x,y)=>x+y,0)/v.length).toFixed(2);
      return {pixels:W*H,meanAbsRGB:+(sum/(3*W*H)).toFixed(2),dropRedMinusGreen:avg(red),
              draftGreenMinusRed:avg(green)};
    }""")
    assert result['meanAbsRGB'] > 10, result
    assert min(result['dropRedMinusGreen'], result['draftGreenMinusRed']) > 0, result
    assert not errors, errors
    print(json.dumps(result, indent=2))
