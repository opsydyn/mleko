from pathlib import Path
dst=Path(__file__).resolve().parent
src=dst.parent/'audio-sync'
s=(src/'long-browser.mjs').read_text()
def change(a,b):
 global s
 assert s.count(a)==1,a
 s=s.replace(a,b)
change('import { chromium }','import { observeGpu } from "../../apps/playground/browser/gpu-probe.ts";\nimport { chromium }')
change('./audio-tap.js','../audio-sync/audio-tap.js')
change('./long-preset.milk','../audio-sync/long-preset.milk')
change('await page.addInitScript(instrument);','await page.addInitScript(observeGpu);\n  await page.addInitScript(instrument);')
change('/?probe&clock=manual','/?probe&clock=manual&profile=authentic')
change('s.lastPassCount = passes;', """s.lastPassCount = passes;
    s.sizes[surface.width+"x"+surface.height]=(s.sizes[surface.width+"x"+surface.height]||0)+1;
    s.draws[passes]=(s.draws[passes]||0)+1;
    if(s.frameStamps.length % 600 === 0) s.resources.push({frame:s.frameStamps.length,...window.widmoProbe.stats});""")
change('frameStamps: [],','frameStamps: [], sizes:{}, draws:{}, resources:[],')
change('audio: s.audio,','audio: s.audio, sizes:s.sizes, draws:s.draws, resources:s.resources, beforeClose:window.widmoProbe.stats,')
change('await page.close();',"""await page.evaluate(()=>{for(const b of window.longRun.free)b.destroy()});
  await page.getByRole("button",{name:"Close session",exact:true}).click();
  await page.getByRole("status").filter({hasText:"Session closed"}).waitFor();
  raw.afterClose=await page.evaluate(()=>window.widmoProbe.stats);
  await page.close();""")
change('started: new Date().toISOString(),','profile:"authentic", started: new Date().toISOString(),')
(dst/'run.generated.mjs').write_text(s)
