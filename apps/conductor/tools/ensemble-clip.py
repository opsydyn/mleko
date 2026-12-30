"""Step the offline Ensemble motion preview on the recording clock, with no audio."""

import hashlib
import json
import shutil
import subprocess
from base64 import b64decode
from pathlib import Path

from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[1]
player = root / 'dist/Ensemble.html'
movie = root / 'dist/Ensemble.mp4'
fps, frames, turn = 24, 180, 72

capture = """({fps, turn}) => {
  const view = document.getElementById('scenePreview');
  const slider = document.getElementById('sceneSeek');
  const timeline = mleko.engine.motionTimeline();
  const onset = timeline.entries[2].time;
  const actors = mleko.engine.current.motionActors;
  const tint = {halo:'#ffe9cb', bloom:'#76dfff', iris:'#ff629d', shards:'#ffb34e'};
  const samples = [];
  Object.assign(view.style, {width:'1280px', height:'604px'});
  const gl = view.getContext('webgl2');
  const frame = document.createElement('canvas');
  frame.width = 1280;
  frame.height = 720;
  const g = frame.getContext('2d', {alpha:false});
  const ink = '#fff0de';
  const draw = (x, y, label, colour, font, align = 'left') => {
    g.font = font;
    g.fillStyle = colour;
    g.textAlign = align;
    g.fillText(label, x, y);
  };
  slider.step = 'any';
  window.capture = i => {
    const time = onset + (i - turn) / fps;
    slider.value = time;
    slider.dispatchEvent(new Event('input'));
    const {voices} = JSON.parse(view.dataset.pose);
    if (gl.isContextLost() || gl.getError() || view.width !== 1280 || view.height !== 604 ||
        voices.map(v => v.voice).join() !== 'lead,luna,sol' || Math.abs(+slider.value-time) > 1e-8)
      throw Error('Ensemble clock or canvas unavailable at frame ' + i);
    const beat = timeline.beatAt(time);
    g.fillStyle = '#080d1a';
    g.fillRect(0,0,1280,720);
    g.drawImage(view,0,32);
    // Verify that no bright subject reaches a preview edge before adding the readouts.
    let rim = 0;
    for (const rect of [[0,32,1280,2],[0,634,1280,2],[0,32,2,604],[1278,32,2,604]]) {
      const rgba = g.getImageData(...rect).data;
      for (let j = 0; j < rgba.length; j += 4)
        rim = Math.max(rim,rgba[j],rgba[j+1],rgba[j+2]);
    }
    samples.push({time,beat,rim,voices});
    draw(38,51,'MLEKO',tint.iris,'bold 18px monospace');
    draw(117,51,'/', '#62708a','18px monospace');
    draw(153,52,'Ensemble',ink,'bold 29px Arial');
    draw(1242,51,'BEAT  ' + beat.toFixed(2).padStart(5,'0'),tint.bloom,'bold 21px monospace','right');
    for (const [j, index] of [1,0,2].entries()) {
      const {voice, weights} = voices[index];
      const x = 38 + 426*j;
      const dominant = weights.indexOf(Math.max(...weights));
      const name = actors[dominant];
      draw(x,660,voice[0].toUpperCase()+voice.slice(1),ink,'bold 21px Arial');
      draw(x+352,659,name + '  ' + (weights[dominant]*100).toFixed(1)+'%',
        tint[name],'bold 17px monospace','right');
      let left = x;
      for (const [k,w] of weights.entries()) {
        const width = Math.round(352*w);
        g.fillStyle = tint[actors[k]];
        g.fillRect(left,677,width,4);
        left += width;
      }
    }
    return frame.toDataURL('image/jpeg',.992).split(',')[1];
  };
  window.readSamples = () => ({actors, samples});
}"""

errors = []
command = [
    'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'image2pipe', '-framerate', str(fps), '-vcodec', 'mjpeg', '-i', 'pipe:0',
    '-an', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-threads', '2',
    '-preset', 'fast', '-crf', '15', '-movflags', '+faststart', str(movie),
]
page_html = player.read_bytes()
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
) as browser:
    page = browser.new_page(offline=True, viewport=dict(width=1480, height=1040))
    page.set_default_timeout(120000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:300]) if m.type == 'error' else None)
    page.set_content(page_html.decode())
    page.wait_for_function("() => !!document.getElementById('scenePreview')?.dataset.pose")
    page.evaluate(capture, dict(fps=fps, turn=turn))
    with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
        for i in range(frames):
            image = page.evaluate('capture', i)
            encoder.stdin.write(b64decode(image))
            if i % fps == 0:
                print('Ensemble', i, flush=True)
        encoder.stdin.close()
        assert encoder.wait() == 0
    data = page.evaluate('readSamples()')
    assert not errors, errors

samples = data['samples']
assert len(samples) == frames and abs(samples[turn]['beat'] - 16) < 1e-8
assert samples[-1]['voices'][0]['weights'][data['actors'].index('iris')] == 1
for sample in samples:
    for voice in sample['voices']:
        assert abs(sum(voice['weights']) - 1) < 1e-8
data.update(
    player_sha256=hashlib.sha256(page_html).hexdigest(),
    movie_sha256=hashlib.sha256(movie.read_bytes()).hexdigest(),
    fps=fps, frames=frames, turn=turn,
    maxEdgeChannel=max(s['rim'] for s in samples), errors=errors,
)
(root / 'evidence/ensemble-clip.json').write_text(json.dumps(data, indent=2) + '\n')
print('Peak edge channel', data['maxEdgeChannel'])
