"""Smoke-test four profiles on three Milk backends at a paused playhead."""
import json
import shutil
from base64 import b64encode
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
errors, samples=[], {}
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1360,height=920),reduced_motion='no-preference')
    p.set_default_timeout(60000)
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
    p.set_content((root/'dist/Prism.html').read_text())
    p.wait_for_function('() => window.mleko?.points?.length === 9 && !!mleko.modulation')
    stage=p.frame_locator('#stage').locator
    for backend,button,layer in [('graph','#milkGraph','#milkGPU'),('gpu','#milkFast','#milkGPU'),('wasm','#milkNative','#milkStage')]:
        stage(button).click()
        samples[backend]={}
        for index,family in enumerate(['trance','techno','metal','other']):
            # Demand a freshly completed frame from this specific backend.
            stage(layer).evaluate('canvas=>delete canvas.dataset.renderer')
            p.click('[data-genre="'+family+'"]')
            p.wait_for_function('family=>mleko.modulation.genre===family',arg=family)
            expect(stage(layer)).to_have_attribute('data-renderer',backend,timeout=30000)
            p.mouse.move(1,1)
            capture = p.screenshot(clip=dict(x=250,y=236,width=820,height=460))
            color = p.evaluate("""async src=>{
              const picture=new Image();
              picture.src='data:image/png;base64,'+src;
              await picture.decode();
              const c=document.createElement('canvas');
              c.width=picture.width;c.height=picture.height;
              const ctx=c.getContext('2d');
              ctx.drawImage(picture,0,0);
              const pixels=ctx.getImageData(0,0,c.width,c.height).data;
              const rgb=[0,0,0];
              for(let i=0;i<pixels.length;i+=4)
                for(let j=0;j<3;j++)rgb[j]+=pixels[i+j];
              return rgb.map(v=>Math.round(4*v/pixels.length));
            }""",b64encode(capture).decode())
            samples[backend][family]=color
            if index < 3:
                assert max(color) == color[2-index] and max(color)-min(color)>12, samples
            assert p.evaluate('mleko.modulation.milk.q'+str(10+index))==1
    assert not errors,errors
    print(json.dumps(samples,indent=2))
