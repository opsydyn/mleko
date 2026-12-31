"""Film the original and three returns in the packed Variations Motion preview.

The two panes are independent seeks through the actual editor. Since the same
source is used three times, its first pass is reused at matching beat offsets.
The clip carries no audio. JSON on stdout records the measured frame checks.
"""
from base64 import b64decode
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
import sys
from time import monotonic

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
movie = root / 'dist/Variations.mp4'
player = (root / 'dist/Variations.html').read_bytes()
fps = 24
capture = """({fps,wave,duration}) => {
  const view = document.getElementById('scenePreview');
  const slider = document.getElementById('sceneSeek');
  const gl = view.getContext('webgl2');
  const engine = mleko.engine;
  const timeline = engine.motionTimeline();
  const matches = engine.refrains().filter(m => m.from===32);
  if(matches.length!==3 || matches.some((m,j) => m.at!==40+8*j ||
     m.beats!==6 || m.evolution.inputs.visits!==j+1)) throw Error('Expected three returns');
  const w = 744, h = 426, gap = 28, left = 42, right = left+w+gap, top = 168;
  Object.assign(view.style, {width:w+'px',height:h+'px'});
  slider.step='any';
  const frame = document.createElement('canvas');
  frame.width = 1600;
  frame.height = 900;
  const g = frame.getContext('2d',{alpha:false,willReadFrequently:true});
  const ink='#fff0de', cyan='#7de3f3', rose='#ff689f', muted='#a5afc7', rule='#29324a';
  const accents=[rose,'#c8a4ff','#ffbf70'];
  const mono = 'bold 22px monospace';
  function rect(x,y,width,height,colour) {
    g.fillStyle=colour; g.fillRect(x,y,width,height);
  }
  function text(x,y,label,colour,font,align='left',max=1600) {
    g.font=font; g.fillStyle=colour; g.textAlign=align;
    const width=g.measureText(label).width;
    if(width>max || (align==='left' ? x+width>1600 : x-width<0)) throw Error('Label overflow '+label);
    g.fillText(label,x,y);
  }
  function dot(x,y,r,colour) {
    g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fillStyle=colour; g.fill();
  }
  const pad = x => String(x).padStart(2,'0');
  const signed = (n,k=0) => (n>0?'+':'')+n.toFixed(k);
  const originals = [];
  function seek(t) {
    slider.value=t;
    slider.dispatchEvent(new Event('input'));
    const pose=JSON.parse(view.dataset.pose);
    if (gl.isContextLost() || gl.getError() || view.width!==w || view.height!==h ||
        Math.abs(+slider.value-t)>1e-8 || pose.voices?.length!==3)
      throw Error('Preview unavailable at ' + t);
    return pose;
  }
  function pane(x,colour,title,beat,start,end,t,phase) {
    dot(x+8,131,8,colour);
    text(x+30,141,title,ink,'bold 31px Arial');
    text(x+w,139,'BEAT  '+beat.toFixed(2),colour,mono,'right');
    const y=653, n=124;
    for(let i=0;i<n;++i) {
      const f=(i+.5)/n;
      const amp=wave[Math.floor((start+(end-start)*f)*wave.length/duration)];
      const size=Math.round(3+33*amp);
      rect(x+1+i*6,y-size,3,size*2,f<=phase?colour:'#4e5e7a');
    }
    const cursor=x+phase*w;
    rect(cursor-1,y-45,2,90,ink);
    dot(cursor,y-46,4,ink);
    text(x,732,start.toFixed(2)+' s',muted,'20px monospace');
    text(x+w,732,end.toFixed(2)+' s',muted,'20px monospace','right');
    text(x+w/2,733,t.toFixed(2)+' s',colour,mono,'center');
  }
  function meter(x,label,value,colour) {
    text(x,802,label,muted,'22px Arial','left',222);
    text(x,855,value,colour,'bold 30px monospace','left',222);
  }
  const checks=[], middle=[];
  function difference(a,b) {
    let v=0;
    for(let i=0;i<a.length;i++) v+=Math.abs(a[i]-b[i]);
    return v/(w*h*3);
  }
  const n=Math.round((matches[0].end-matches[0].start)*fps);
  window.capture = id => {
    const j=Math.floor(id/n), i=id%n, p=matches[j];
    const phase=i/n, beat=phase*p.beats, colour=accents[j];
    const t=timeline.secondsAt(p.at+beat), s=timeline.secondsAt(p.from+beat);
    const {inputs,outputs}=p.evolution;
    rect(0,0,1600,900,'#080d1a');
    text(left,66,'mleko',ink,'bold 46px Arial');
    dot(180,60,6,rose);
    rect(215,31,2,40,rule);
    text(245,66,'Variations',ink,'bold 44px Arial');
    text(1158,61,'NIGHT CURRENT',muted,mono,'right');
    for(let k=0;k<3;k++){
      const x=1210+121*k;
      const c=k===j?colour:'#344056';
      text(x,60,pad(k+1),c,mono);
      rect(x+39,49,66,5,rule);
      rect(x+39,49,k===j ? 66*phase : k<j ? 66:0,5,k===j ? colour:muted);
    }
    rect(left,92,1516,1,rule);
    pane(left,cyan,'Original phrase',p.from+beat,p.sourceStart,p.sourceEnd,s,phase);
    pane(right,colour,'Return '+pad(inputs.visits),p.at+beat,p.start,p.end,t,phase);
    if (j===0) {
      seek(s);
      g.drawImage(view,left,top);
      originals.push(g.getImageData(left,top,w,h));
    } else g.putImageData(originals[i],left,top);
    const pose=seek(t);
    if (i===Math.floor(n/2)) {
      if(pose.recall?.weight!==1 || Math.abs(pose.recall.sourceTime-s)>1e-8)
        throw Error('Midpoint missing its full recall');
    }
    g.drawImage(view,right,top);
    if (i===Math.floor(n/2)) {
      const pixels=g.getImageData(right,top,w,h).data;
      checks.push({visit:inputs.visits,originalBeat:p.from+beat,returnBeat:p.at+beat,
                   vsOriginal:difference(originals[i].data,pixels),
                   vsPrevious:middle.map(x=>difference(x,pixels))});
      middle.push(pixels);
    }
    rect(left,755,1516,1,rule);
    meter(left,'Brightness',signed(inputs.brightness*100,1)+'%',cyan);
    meter(left+252,'3D rotation',signed(outputs.turn*360)+'°',ink);
    meter(left+504,'Hue rotation',signed(outputs.hue*360)+'°',ink);
    rect(799,784,1,78,rule);
    meter(right+12,'Pad shift',signed(outputs.shift),colour);
    meter(right+260,'Offbeat shift',signed(outputs.swing,3)+' beat',colour);
    meter(right+508,'Tap pressure',signed(outputs.pressure*100,1)+'%',colour);
    return frame.toDataURL('image/jpeg',.992).split(',')[1];
  };
  window.report = () => ({frames:n*matches.length,perReturn:n,checks,matches});
  return n*matches.length;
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
    page.set_content(player.decode())
    page.wait_for_function("""() => !!document.getElementById('scenePreview')?.dataset.pose
        && window.mleko?.engine?.refrains().length>=3""")
    frames = page.evaluate(capture, dict(fps=fps, wave=track['wave'],
                                         duration=track['frames']/track['sr']))
    with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
        for i in range(frames):
            image = page.evaluate('capture', i)
            encoder.stdin.write(b64decode(image))
            if i % 16 == 0:
                print(i, '/', frames, round(monotonic()-start, 1), 'seconds', file=sys.stderr, flush=True)
        encoder.stdin.close()
        assert encoder.wait() == 0
    data = page.evaluate('report()')
    assert not errors, errors
    assert len(data['checks'])==3
    assert all(min([c['vsOriginal'], *c['vsPrevious']])>0.1 for c in data['checks'])
    data.update(browser=browser.version,fps=fps,player_sha256=sha256(player).hexdigest(),
                movie_sha256=sha256(movie.read_bytes()).hexdigest())
    print(json.dumps(data, indent=2))
