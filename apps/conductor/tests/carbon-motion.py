"""Render a silent, deterministic excerpt with the packed Blood score and Carbon canvas."""
import base64, json, shutil, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
fps=30
seconds=12
start=11
out=root/'dist/Carbon.mp4'
with sync_playwright() as pw, pw.chromium.launch(executable_path=shutil.which('chromium'),
    args=['--mute-audio']) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1280,height=720))
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda r:errors.append(r.url[:60]))
    p.set_content((root/'dist/Carbon.html').read_text())
    p.wait_for_function('()=>window.mleko && !mleko.busy && mleko.deck(0) && mleko.deck(1)')
    p.add_script_tag(content=(root/'src/carbon-art.mjs').read_text().replace('export function','function',1))
    p.evaluate("""()=>{
      const view=document.createElement('canvas');
      view.style='display:block;position:fixed;left:0;top:0;width:1280px;height:720px';
      document.body.append(view);
      const c=view.getContext('2d',{alpha:false});
      const field=createCarbonArt(view);
      field.resize();
      const colors=mleko.plan.decks.map(d=>d.ink);
      const [ice,peach]=colors,cream='#fff2df',muted='#a8b5c7';
      function type(x,y,s,color,size=15,align='left',face='monospace'){
        c.font=size+'px '+face;c.textAlign=align;c.fillStyle=color;c.fillText(s,x,y);
      }
      window.sampleAt=time=>{
        const f=mleko.frameAt(time,time);
        field.draw(f,colors);
        c.setTransform(1,0,0,1,0,0);
        type(46,63,'Carbon',cream,38,'left','Arial');
        type(47,93,'MLEKO   /   BLOOD + WASM',muted,13);
        type(1234,46,'SILENT PREVIEW',muted,13,'right');
        type(1234,75,'BEAT '+String(1+Math.floor(f.cycleBeat)).padStart(2,'0')+' / '+mleko.plan.cycle,cream,16,'right');
        const shade=c.createLinearGradient(0,584,0,700);
        shade.addColorStop(0,'#070c1800');shade.addColorStop(.5,'#070c18d9');shade.addColorStop(1,'#070c18');
        c.fillStyle=shade;c.fillRect(0,584,1280,136);
        for(const [i,d] of [f.a,f.b].entries()){
          const align=i?'right':'left', x=i?1234:46, ink=colors[i];
          type(x,651,(i?'B    ':'A    ')+mleko.deck(i).name,cream,21,align,'Arial');
          type(x,682,d.bpm.toFixed(1)+' BPM   /   '+d.section.toUpperCase(),ink,15,align);
        }
        const grad=c.createLinearGradient(446,0,834,0);
        grad.addColorStop(0,ice);grad.addColorStop(1,peach);
        c.fillStyle=grad;c.fillRect(446,671,388,4);
        c.fillStyle=cream;c.fillRect(440+f.mix*388,660,12,26);
        type(640,640,(f.b.section==='breakdown'?'B BREAKDOWN   /   BRING A FORWARD':'AUTO MIX   /   CLOCK A'),cream,15,'center');
        type(422,678,'A',ice,18,'center');type(858,678,'B',peach,18,'center');
        return view.toDataURL('image/jpeg',.96).split(',')[1];
      };
    }""")
    command=['ffmpeg','-loglevel','error','-y','-f','image2pipe','-framerate',str(fps),
      '-vcodec','mjpeg','-i','pipe:0','-an','-c:v','libx264','-preset','veryfast','-crf','16',
      '-threads','3','-pix_fmt','yuv420p','-movflags','+faststart',str(out)]
    with subprocess.Popen(command,stdin=subprocess.PIPE) as ff:
        try:
            for i in range(fps*seconds):
                jpeg=p.evaluate('t=>sampleAt(t)',start+i/fps)
                ff.stdin.write(base64.b64decode(jpeg))
                if i==6*fps:
                    p.screenshot(path=str(root/'evidence/CarbonHandoff.png'))
        finally:
            ff.stdin.close()
        assert ff.wait()==0
    assert not errors, errors
    streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(out)]))['streams']
    assert len(streams)==1 and int(streams[0]['nb_frames'])==fps*seconds
    print(json.dumps(dict(firstSecond=start,frames=seconds*fps,fps=fps,silent=True,
        width=streams[0]['width'],height=streams[0]['height'],codec=streams[0]['codec_name'],errors=errors)))
