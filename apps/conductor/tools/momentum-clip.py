"""Silent A/B recording of two real preview renders. No wall-clock speed claims."""
import json
from base64 import b64decode
from pathlib import Path
import shutil
import subprocess
from playwright.sync_api import sync_playwright,expect

root = Path(__file__).resolve().parents[1]
clip = root/'dist/Momentum.mp4'
fps, count, turn = 30, 225, 90
errors = []
script = """({count,turn,fps})=>{
  const slider = document.getElementById('sceneSeek');
  const view = document.getElementById('scenePreview');
  const clock = mleko.engine.motionTimeline(), onset=clock.entries[2].time;
  Object.assign(view.style,{width:'720px',height:'494px'});
  const frame = document.createElement('canvas');
  frame.width=720;
  frame.height=494;
  const ctx=frame.getContext('2d',{alpha:false});
  const composite=document.createElement('canvas');
  composite.width=1440;
  composite.height=810;
  const g=composite.getContext('2d',{alpha:false});
  const keys=['halo','bloom','iris'];
  const inks=['#ffedda','#7adffc','#ff659c'];
  const time=i=>onset+(i-turn)/fps;
  const samples={};
  window.captureSide=(mode,i)=>{
    const t=time(i);
    slider.step='any';
    slider.value=t;
    slider.dispatchEvent(new Event('input'));
    const pose=JSON.parse(view.dataset.pose);
    const gl=view.getContext('webgl2');
    if (gl.isContextLost() || gl.getError() || view.width!==720 || view.height!==494)
      throw Error('WebGL preview capture failed');
    if (i===turn && pose.momentum!==mode) throw Error('Wrong key mode');
    const rate=Object.values(pose.velocity).reduce((a,v)=>a+Math.max(0,v),0);
    (samples[mode]??=[]).push({w:keys.map(k=>pose.weights[k]),rate});
    ctx.drawImage(view,0,0);
    return frame.toDataURL('image/jpeg',.99);
  };
  window.measures=()=>samples;
  const text=(x,y,s,ink,font,align='left')=>{
    g.fillStyle=ink;
    g.font=font;
    g.textAlign=align;
    g.fillText(s,x,y);
  };
  const decode=async url=>{
    const img=new Image();
    img.src=url;
    await img.decode();
    return img;
  };
  window.compose=async ({a,b,i})=>{
    const [reset,carry]=await Promise.all([decode(a),decode(b)]);
    g.fillStyle='#080d1a'; g.fillRect(0,0,1440,810);
    const beat=clock.beatAt(time(i));
    text(32,40,'MLEKO   /   CONTINUUM',inks[2],'bold 16px monospace');
    text(32,87,'Momentum',inks[0],'bold 38px Arial');
    text(1408,42,'BEAT  '+beat.toFixed(2).padStart(5,'0'),inks[1],'bold 18px monospace','right');
    text(1408,83,'Redirect at beat 16',inks[0],'20px Arial','right');
    const bg='#263045';
    g.fillStyle=bg;g.fillRect(0,108,1440,1);
    for(const [side,mode] of ['reset','carry'].entries()){
      const x=side*720, p=samples[mode][i], left=x+32;
      const active=side ? '#78e1d6' : '#c5cce0';
      g.drawImage(side?carry:reset,x,109);
      text(left,150,side?'Carry velocity':'Reset velocity',active,'bold 24px Arial');
      text(x+688,149,(100*p.rate).toFixed(1)+'%/s',active,'bold 20px monospace','right');
      g.fillStyle=bg;g.fillRect(x,603,720,1);
      const pathX=j=>left+j*656/(count-1);
      for(const [k,name] of keys.entries()){
        const col=left+k*234;
        text(col,650,name,inks[k],'bold 19px monospace');
        text(col+180,650,(p.w[k]*100).toFixed(1)+'%',inks[k],'19px monospace','right');
        g.beginPath();
        samples[mode].forEach((point,j)=>g.lineTo(pathX(j),768-84*point.w[k]));
        g.strokeStyle=inks[k];g.lineWidth=2.3;g.stroke();
      }
      g.fillStyle='#aba4fd';g.fillRect(pathX(turn),676,1,100);
      g.fillStyle='#ffffff';g.fillRect(pathX(i)-1,673,2,106);
      g.beginPath();g.moveTo(pathX(i)-6,672);g.lineTo(pathX(i),681);g.lineTo(pathX(i)+6,672);
      g.fill();
    }
    g.fillStyle=bg;g.fillRect(719,109,2,701);
    return composite.toDataURL('image/jpeg',.985).split(',')[1];
  };
}"""
with sync_playwright() as pw,pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1480,height=1040))
    p.set_default_timeout(120000)
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text[:300]) if m.type=='error' else None)
    p.set_content((root/'dist/Momentum.html').read_text())
    p.wait_for_function("() => !!document.getElementById('scenePreview')?.dataset.pose")
    p.evaluate(script,dict(count=count,turn=turn,fps=fps))
    sides = {}
    for mode in ['carry','reset']:
        if mode=='reset':
            p.locator('#moMomentum').select_option(mode)
        expect(p.locator('#moMomentum')).to_have_value(mode)
        sides[mode]=[]
        for i in range(count):
            if i%fps==0:
                print(mode,i,flush=True)
            data=p.evaluate('([m,i])=>captureSide(m,i)',[mode,i])
            sides[mode].append(data)
    samples=p.evaluate('measures()')
    assert all(a==b for a,b in zip(sides['carry'][:turn+1],sides['reset'][:turn+1]))
    assert sides['carry'][turn+15]!=sides['reset'][turn+15]
    assert samples['carry'][turn]['rate'] > .16 and samples['reset'][turn]['rate'] < 1e-8
    for series in samples.values():
        assert series[-1]['w']==[0,0,1]
    (root/'evidence/momentum-clip.json').write_text(json.dumps(samples,indent=2)+'\n')
    cmd=['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',str(fps),
         '-vcodec','mjpeg','-i','pipe:0','-an','-pix_fmt','yuv420p','-c:v','libx264','-threads','2',
         '-preset','fast','-crf','15','-movflags','+faststart',str(clip)]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as encoder:
        for i in range(count):
            data=p.evaluate('compose',dict(i=i,a=sides['reset'][i],b=sides['carry'][i]))
            encoder.stdin.write(b64decode(data))
        encoder.stdin.close()
        assert encoder.wait()==0
    assert not errors,errors

