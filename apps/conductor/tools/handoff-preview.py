"""Capture the live Carbon surface at exact musical instants, without audio.

The test page exposes only the production clock and draw callback. Both
bundled recordings are decoded and analysed as in the normal player. The
clock advances in 10 ms rows independent of the speed of screen capture.
"""
from pathlib import Path
import json
import shutil
import subprocess
import sys
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
variant = next((name for name in ('Conductor','Counterpoint','Stems')
                if '--'+name.lower() in sys.argv),'Handoff')
video = root / ('evidence/'+variant+'.mp4')
video.parent.mkdir(exist_ok=True)
fps, count = 24, 336 if variant=='Conductor' else 240
html = (root / ('dist/Carbon-'+variant+'.html')).read_text()
row_at = 'function rowAt(at=current()){'
loaded = 'await Promise.all([load(0),load(1)]);'
assert html.count(row_at) == 1 and html.count(loaded) == 1
html = html.replace(row_at, row_at + '\n    if(window.clipRow)return window.clipRow;')
html = html.replace(loaded, loaded + """
{
  const tracks=decks.map((d,i)=>({...transport.state(i),grid:d.grid,playing:true}));
  const clock=createCarbonClock(engine.carbon,plan,tracks);
  const rows=Array.from({length:2001},()=>clock.next());
  const start=plan.conduct ? 2.3 : plan.counterpoint ? .55 : rows.findIndex(r=>r.handoff.phase==='mixing')/100;
  const end=plan.conduct ? start+14 : plan.counterpoint ? start+10 : rows.findIndex(r=>r.handoff.phase==='landed')/100;
  window.clipRange={start,end};
  window.renderAt=seconds=>{
    const step=100*seconds,index=Math.floor(step);
    const r=clock.interpolate(rows[index],rows[index+1],step-index);
    if(!window.clipRow){window.clipRow=r;change();}
    window.clipRow=r;
    cancelAnimationFrame(renderId);
    draw();
    cancelAnimationFrame(renderId);
    renderId=0;
    const f=snapshot(r);
    if(plan.counterpoint){
      const {scene,lights}=f.stems;
      const c=f.stems.conductor;
      if(c)return [c.section,c.focus,c.at,c.confidence,...c.sources,scene.progress,...lights];
      return [scene.index,scene.beat,scene.progress,...lights];
    }
    return [r.handoff.phase,r.handoff.leader,f.mix,f.merge||0,r.handoff.tempo,...(f.stems?.lights??[])];
  };
}
""")
errors, rows = [], []
with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which('chromium'), args=['--mute-audio']) as browser:
    p = browser.new_page(offline=True, viewport={'width': 1440, 'height': 900},
                         reduced_motion='no-preference')
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('request', lambda req: errors.append(req.url[:90]))
    p.set_content(html)
    p.wait_for_function('()=>!!window.renderAt',timeout=30000)
    interval = p.evaluate('clipRange')
    begin = interval['start'] if variant in ('Conductor','Counterpoint') else interval['end'] - 8.5
    assert 0 <= begin <= interval['start'] < interval['end'] < 18
    print('Source clock',interval,'preview starts at', begin,flush=True)
    writer = subprocess.Popen([
        'ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe',
        '-framerate',str(fps),'-c:v','png','-i','pipe:0','-an','-c:v','libx264',
        '-preset','veryfast','-crf','14','-threads','3','-pix_fmt','yuv420p',
        '-movflags','+faststart',str(video)
    ],stdin=subprocess.PIPE)
    try:
        for i in range(count):
            rows.append(p.evaluate('renderAt', begin + i/fps))
            writer.stdin.write(p.screenshot(type='png'))
            if i % 48 == 0 or i == 204:
                print(i,rows[-1],flush=True)
    finally:
        writer.stdin.close()
        status=writer.wait()
    assert status == 0
assert not errors,errors
if variant=='Conductor':
    changes=[r[:3] for i,r in enumerate(rows) if i==0 or r[0]!=rows[i-1][0]]
    assert [s[0] for s in changes]==['flow','buildup','drop','breakdown','drop'],changes
    assert {r[1] for r in rows}=={0,1} and len(set(tuple(r[4:8]) for r in rows))>=4
    assert any(0<r[8]<1 for r in rows)
    (root/'evidence/conductor-preview.json').write_text(json.dumps(dict(
        begin=begin,end=begin+count/fps,fps=fps,changes=changes,
        fields=['section','focus','anchor','confidence','vocals','drums','bass','harmony','progress',
                'aVocals','aDrums','aBass','aHarmony','bVocals','bDrums','bBass','bHarmony'],rows=rows),indent=2)+'\n')
elif variant=='Counterpoint':
    changes=[r[0] for i,r in enumerate(rows) if i==0 or rows[i-1][0]!=r[0]]
    assert changes[:5]==[0,1,2,3,0],changes
    assert all(max(row[j] for row in rows)>.01 and min(row[j] for row in rows)==0 for j in range(3,11))
    assert all(any(0<row[2]<1 and row[0]==k for row in rows) for k in range(4))
    (root/'evidence/counterpoint-preview.json').write_text(json.dumps(dict(
        begin=begin,end=begin+count/fps,fps=fps,changes=changes,
        fields=['scene','cycleBeat','fade','aVocals','aDrums','aBass','aHarmony',
                'bVocals','bDrums','bBass','bHarmony'],rows=rows),indent=2)+'\n')
else:
    assert list(dict.fromkeys(r[0] for r in rows)) == ['waiting','mixing','landed']
    assert rows[0][1:3] == [0,0] and rows[-1][1:3] == [1,1]
    assert max(r[3] for r in rows) > .97 and rows[-1][3] == 0
    assert max(r[4] for r in rows)-min(r[4] for r in rows)>2
if variant=='Stems':
    assert all(len(row)==13 for row in rows)
    assert all(max(row[j] for row in rows)-min(row[j] for row in rows)>.05 for j in range(5,13))
    (root/'evidence/stems-preview.json').write_text(json.dumps(dict(
        begin=begin,end=begin+count/fps,fps=fps,
        fields=['phase','leader','mix','merge','tempo','aVocals','aDrums','aBass','aHarmony',
                'bVocals','bDrums','bBass','bHarmony'],rows=rows),indent=2)+'\n')
report=json.loads(subprocess.check_output([
    'ffprobe','-v','error','-show_streams','-show_frames','-show_entries',
    'stream=codec_name,codec_type,width,height,avg_frame_rate,duration,nb_frames:frame=best_effort_timestamp_time',
    '-of','json',str(video)
]))
stream,=report['streams']
assert stream['codec_name']=='h264' and stream['codec_type']=='video'
assert (stream['width'],stream['height'])==(1440,900)
assert stream['avg_frame_rate']==f'{fps}/1' and int(stream['nb_frames'])==count
assert len(report['frames'])==count and float(stream['duration'])==count/fps
for i,frame in enumerate(report['frames']):
    assert abs(float(frame['best_effort_timestamp_time'])-i/fps)<1e-6
print('Verified', stream, video.stat().st_size, 'bytes')
