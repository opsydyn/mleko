"""Compare rendered Stage pixels at a fixed clock, away from genre controls."""
import json
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
errors=[]
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"), args=['--mute-audio']
) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1360,height=920))
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.set_content((root/'dist/Prism-Guide.html').read_text())
    p.wait_for_function('''()=>[...document.querySelectorAll('article img')].every(i=>i.complete&&i.naturalWidth===1360)''')
    for name in ['Trance','Techno','Metal','Neutral']:
        expect(p.locator('article:visible small')).to_contain_text(name)
        p.keyboard.press('ArrowRight')
    p.locator('article:visible button').click()
    expect(p.locator('dialog')).to_be_visible()
    p.keyboard.press('ArrowRight')
    expect(p.locator('dialog img')).to_have_attribute('alt','Techno in Prism at the start of Night Current')
    p.keyboard.press('Escape')
    # Measure the central stage region from the raw captures without the
    # status, style picker, track details, transport or pearl controls.
    measurements=p.evaluate("""()=>{
      const W=820,H=460;
      const canvas=document.createElement('canvas');
      canvas.width=W;canvas.height=H;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const data=Array.from(document.querySelectorAll('article img'),img=>{
        ctx.drawImage(img,-250,-236);
        return ctx.getImageData(0,0,W,H).data;
      });
      const names=['trance','techno','metal','other'],rgb={},difference={};
      data.forEach((v,i)=>{
        const total=[0,0,0];
        for(let k=0;k<v.length;k+=4)
          for(let c=0;c<3;c++)total[c]+=v[k+c];
        rgb[names[i]]=total.map(t=>Math.round(t/(W*H)));
        for(let j=0;j<i;j++){
          let sum=0;
          for(let k=0;k<v.length;k++)sum+=Math.abs(v[k]-data[j][k]);
          difference[names[j]+' vs '+names[i]]=Number((sum/(W*H*3)).toFixed(2));
        }
      });
      return {rgb,difference};
    }""")
    assert min(measurements['difference'].values()) > 10, measurements
    for family, channel in [('trance',2),('techno',1),('metal',0)]:
        rgb=measurements['rgb'][family]
        assert max(rgb)==rgb[channel], (family,rgb)
    for width in [375,768,1024,1360]:
        p.set_viewport_size(dict(width=width,height=920))
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"),width
    assert not errors,errors
    print(json.dumps(measurements,indent=2))
