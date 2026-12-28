"""Render a silent, frame-stepped demonstration from the packaged Motion preview."""
from base64 import b64decode
from pathlib import Path
import json
import shutil
import subprocess

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
clip = root / 'dist/Continuum.mp4'
fps, frames = 30, 300
errors = []

# The only overlay is a transparent readout of the current native cast weights.
# Each frame of the underlying scene comes from the unmodified WebGL renderer.
capture = """({time}) => {
  const view = document.getElementById('scenePreview');
  const seek = document.getElementById('sceneSeek');
  seek.step = 'any';
  seek.value = time;
  seek.dispatchEvent(new Event('input'));
  const pose = JSON.parse(view.dataset.pose);
  const gl = view.getContext('webgl2');
  if (gl.isContextLost() || gl.getError()) throw Error('Preview unavailable');
  const frame = document.createElement('canvas');
  frame.width = 1152;
  frame.height = 648;
  const ctx = frame.getContext('2d');
  ctx.fillStyle = '#080d1a';
  ctx.fillRect(0,0,1152,648);
  ctx.drawImage(view,0,0);
  ctx.textAlign = 'left';
  ctx.font = 'bold 15px monospace';
  ctx.fillStyle = '#ff74a4';
  ctx.fillText('MLEKO  /  ORBIT',32,40);
  ctx.font = 'bold 34px Arial';
  ctx.fillStyle = '#ffedda';
  ctx.fillText('Continuum',30,81);
  ctx.textAlign = 'right';
  const beat = mleko.engine.motionTimeline().beatAt(time);
  ctx.font = '16px monospace';
  ctx.fillStyle = '#bfcbdf';
  ctx.fillText('BEAT  '+beat.toFixed(2).padStart(5,'0'),1120,40);
  ctx.fillStyle = '#222d43';
  ctx.fillRect(0,566,1152,1);
  ['halo','bloom','iris'].forEach((name,i)=>{
    const x = 32 + 372*i, w = pose.weights[name];
    const colour = ['#ffedda','#7adffc','#ff659c'][i];
    ctx.fillStyle = '#273147';
    ctx.fillRect(x,621,344,4);
    ctx.fillStyle = colour;
    ctx.fillRect(x,621,344*w,4);
    ctx.textAlign = 'left';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(name,x,608);
    ctx.textAlign = 'right';
    ctx.font = '17px monospace';
    ctx.fillText((100*w).toFixed(1)+'%',x+344,608);
  });
  return {beat,weights:pose.weights, image:frame.toDataURL('image/jpeg',0.98).split(',')[1]};
}"""

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
) as browser:
    page = browser.new_page(offline=True, viewport=dict(width=1700, height=1120))
    page.set_default_timeout(90000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
    page.set_content((root / 'dist/Continuum.html').read_text())
    page.wait_for_function("() => !!document.getElementById('scenePreview')?.dataset.pose")
    page.locator('#scenePreview').evaluate("c => Object.assign(c.style, {width:'1152px',height:'566px'})")
    at = page.evaluate('mleko.engine.motionTimeline().entries[2].time')
    timeline = []
    cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe',
           '-framerate', str(fps), '-vcodec', 'mjpeg', '-i', 'pipe:0', '-an',
           '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-threads', '2',
           '-preset', 'fast', '-crf', '15', '-movflags', '+faststart', str(clip)]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as encoder:
        for i in range(frames):
            seconds = at + (i - 180) / fps
            result = page.evaluate(capture, dict(time=seconds))
            encoder.stdin.write(b64decode(result.pop('image')))
            timeline.append(dict(frame=i, seconds=seconds, **result))
            if i % fps == 0:
                print(i, result, flush=True)
        encoder.stdin.close()
        assert encoder.wait() == 0
    assert not errors, errors
    assert timeline[0]['weights']['halo'] == 1
    assert abs(timeline[180]['weights']['halo'] - .352) < 1e-8
    assert timeline[-1]['weights']['iris'] == 1
    (root / 'evidence/continuum-clip.json').write_text(json.dumps(timeline, indent=2)+'\n')

