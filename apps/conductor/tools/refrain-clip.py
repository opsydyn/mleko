"""Render both matches in the bundled Refrain player, without playing audio.

Each panel comes from its own seek through the real motion editor. The player
supplies the recorded waveform, the beat boundaries and the actual mix.
"""

from base64 import b64decode
import json
from pathlib import Path
import shutil
import subprocess
from time import monotonic

from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[1]
movie = root / 'dist/Refrain.mp4'
fps = 24
capture = """({fps,wave,duration}) => {
  const view = document.getElementById('scenePreview');
  const slider = document.getElementById('sceneSeek');
  const gl = view.getContext('webgl2');
  const engine = mleko.engine;
  const timeline = engine.motionTimeline();
  const matches = engine.refrains();
  const w = 744, h = 414, gap = 28, left = 42, top = 193;
  Object.assign(view.style, {width:w+'px',height:h+'px'});
  slider.step='any';
  const frame = document.createElement('canvas');
  frame.width = 1600;
  frame.height = 900;
  const g = frame.getContext('2d',{alpha:false,willReadFrequently:true});
  const ink='#fff0de', cyan='#7de3f3', rose='#ff689f', muted='#a5afc7', rule='#29324a';
  function rect(x,y,width,height,colour) {
    g.fillStyle=colour; g.fillRect(x,y,width,height);
  }
  function text(x,y,label,colour,font,align='left') {
    g.font=font; g.fillStyle=colour; g.textAlign=align;
    g.fillText(label,x,y);
  }
  function dot(x,y,r,colour) {
    g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fillStyle=colour; g.fill();
  }
  const mono = 'bold 22px monospace';
  function seek(t) {
    slider.value=t;
    slider.dispatchEvent(new Event('input'));
    const pose=JSON.parse(view.dataset.pose);
    if (gl.isContextLost() || gl.getError() || view.width!==w || view.height!==h ||
        Math.abs(+slider.value-t)>1e-8 || pose.voices?.length!==3)
      throw Error('Preview unavailable at ' + t);
    return pose;
  }
  const pad = x => String(x).padStart(2,'0');
  function pane(x,colour,title,beat,start,end,t,phase) {
    const pose=seek(t);
    g.drawImage(view,x,top);
    dot(x+8,154,8,colour);
    text(x+30,164,title,ink,'bold 31px Arial');
    text(x+w,162,'BEAT  '+beat.toFixed(2).padStart(5,'0'),colour,mono,'right');
    const y=682, n=124;
    for(let i=0;i<n;++i) {
      const f=(i+.5)/n;
      const amp=wave[Math.floor((start+(end-start)*f)*wave.length/duration)];
      const size=Math.round(3+33*amp);
      rect(x+1+i*6,y-size,3,size*2,f<=phase?colour:'#4e5e7a');
    }
    const cursor=x+phase*w;
    rect(cursor-1,y-45,2,90,ink);
    dot(cursor,y-46,4,ink);
    text(x,763,start.toFixed(2)+' s',muted,'20px monospace');
    text(x+w,763,end.toFixed(2)+' s',muted,'20px monospace','right');
    text(x+w/2,764,t.toFixed(2)+' s',colour,mono,'center');
    return pose;
  }
  function difference() {
    const a=g.getImageData(left,top,w,h).data;
    const b=g.getImageData(left+w+gap,top,w,h).data;
    let v=0;
    for(let i=0;i<a.length;i++) v+=Math.abs(a[i]-b[i]);
    return v/(w*h*3);
  }
  let maxError=0, matched=0, separated=0;
  const sequence=[];
  matches.forEach((p,j)=>{
    const count=Math.round((p.end-p.start)*fps);
    for(let i=0;i<count;i++) sequence.push({p,j,i,count});
  });
  window.capture = id => {
    const {p,j,i,count}=sequence[id];
    const phase=i/count;
    const beat=phase*p.beats;
    const t=timeline.secondsAt(p.at+beat);
    const s=timeline.secondsAt(p.from+beat);
    rect(0,0,1600,900,'#080d1a');
    text(left,71,'mleko',ink,'bold 47px Arial');
    dot(182,65,6,rose);
    rect(216,37,2,40,rule);
    text(247,71,'Refrain',ink,'bold 44px Arial');
    text(1300,65,'NIGHT CURRENT',muted,mono,'right');
    text(1558,65,'RETURN  '+pad(j+1)+' / '+pad(matches.length),rose,mono,'right');
    rect(left,105,1516,1,rule);
    pane(left,cyan,'Original phrase',p.from+beat,p.sourceStart,p.sourceEnd,s,phase);
    const now=pane(left+w+gap,rose,'Later phrase',p.at+beat,p.start,p.end,t,phase);
    const weight=now.recall?.weight ?? 0;
    if (weight===1) {
      ++matched;
      if (i===Math.floor(count/2)) maxError=Math.max(maxError,difference());
    }
    if (i===0) separated=Math.max(separated,difference());
    rect(left,802,1516,1,rule);
    text(left,862,'Phrase similarity',muted,'23px Arial');
    text(245,862,(100*p.similarity).toFixed(1)+'%',ink,'bold 25px monospace');
    text(420,861,p.beats+' beats',ink,'bold 23px Arial');
    text(left+w+gap,862,'Visual recall',muted,'23px Arial');
    rect(983,847,472,8,rule);
    rect(983,847,472*weight,8,rose);
    text(1558,862,Math.round(100*weight)+'%',rose,'bold 25px monospace','right');
    return frame.toDataURL('image/jpeg',.992).split(',')[1];
  };
  window.report = () => ({matched,maxError,separated,frames:sequence.length,matches});
  return sequence.length;
}"""

command = [
    'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'image2pipe', '-framerate', str(fps), '-vcodec', 'mjpeg', '-i', 'pipe:0',
    '-an', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-threads', '2',
    '-preset', 'fast', '-crf', '15', '-movflags', '+faststart', str(movie),
]
start = monotonic()
track = json.loads((root / 'assets/track.json').read_text())
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
) as browser:
    page = browser.new_page(offline=True, viewport=dict(width=1480, height=1040))
    page.set_default_timeout(120000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:300]) if m.type == 'error' else None)
    page.set_content((root / 'dist/Refrain.html').read_text())
    page.wait_for_function("""() => !!document.getElementById('scenePreview')?.dataset.pose
        && window.mleko?.engine?.refrains().length===2""")
    frames = page.evaluate(capture, dict(fps=fps, wave=track['wave'],
                                         duration=track['frames']/track['sr']))
    with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
        for i in range(frames):
            image = page.evaluate('capture', i)
            encoder.stdin.write(b64decode(image))
            if i % 12 == 0:
                print(i, '/', frames, round(monotonic()-start, 1), 'seconds', flush=True)
        encoder.stdin.close()
        assert encoder.wait() == 0
    data = page.evaluate('report()')
    assert not errors, errors
    assert data['matched'] > frames * 0.7, data
    assert data['maxError'] < 0.01 and data['separated'] > 0.1, data
    print(json.dumps(data, indent=2))
