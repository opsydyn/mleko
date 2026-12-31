"""Offline recovery, device controls and public/private movie exports on real OPFS."""
from pathlib import Path
import tempfile,hashlib,subprocess,json,shutil,wave,os
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
html=(ROOT/'dist/Carbon-Live.html').read_bytes()
url='https://safeguard.test/local'
errors=[]
out=dict(playerSHA256=hashlib.sha256(html).hexdigest())
ram=Path('/dev/shm')
if ram.is_dir() and shutil.disk_usage(ram).free>512*2**20:os.environ['TMPDIR']=str(ram)
def inspect(path):
 meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',path]))
 pcm=subprocess.check_output(['ffmpeg','-v','error','-i',path,'-map','0:a','-c:a','copy','-f','s24le','-'])
 return [x['codec_type'] for x in meta['streams']],pcm
with tempfile.TemporaryDirectory() as work,sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which("chromium"),args=['--mute-audio']) as browser:
 work=Path(work)
 ctx=browser.new_context(offline=True,viewport=dict(width=1440,height=900))
 ctx.route(url,lambda r:r.fulfill(body=html,content_type='text/html'))
 def load():
  global page,js,wait
  page=ctx.new_page()
  page.on('pageerror',lambda e:(errors.append(str(e)),print('ERROR',str(e)[:230])))
  js,wait=page.evaluate,page.wait_for_function
  page.goto(url)
  wait("()=>window.mleko?.take && !mleko.take.read().busy && mleko.stage.last && mleko.take.read().safety.available!=null",timeout=55000)
  print('ready',js('mleko.take.read().safety'))
  assert js('mleko.take.read().safety.available')
 def snap(key):
  if os.environ.get('SHOTS'):page.screenshot(path=Path(os.environ['SHOTS'])/(key+'.png'))
 def key(k):page.click('[data-take="'+k+'"] button')
 def trace(k):page.click('[data-trace-key="'+k+'"] button')
 def setup():
  if page.locator('body[data-desk="perform"]').count():
   page.click('[data-desk-key="compose"] button')
  if page.locator('#safeRack[hidden]').count():
   page.click('[data-desk-key="setup"] button')
 def record():
  trace('live')
  assert not js('mleko.take.read().film.enabled')
  trace('replay');wait("mleko.trace.read().beat>1")
  key('record')
  if page.is_visible('#takeConfirm'):key('confirm')
  wait("['error','recording'].includes(mleko.take.read().status)||mleko.take.read().error")
  assert js("mleko.take.read().status==='recording'"),js('mleko.take.read().error')
  for value in [32,78,56,94]:
   js('''v=>{const el=document.querySelector('#traceTouch');el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))}''',value)
   page.wait_for_timeout(105)
  wait('mleko.take.read().committed>mleko.take.read().sampleRate')
 def download(fn):
  with page.expect_download(timeout=60000) as ev:fn()
  file=ev.value
  name=work/file.suggested_filename;file.save_as(name)
  return name
 def recover():
  setup()
  page.click('#safeLibrary')
  wait("document.querySelector('#safeList button')")
  if out.get('interrupted') is None:snap('recovery')
  page.locator('#safeList button').first.click()
  page.click('#safeAccept')
  wait('!safeDialog.open || !!mleko.take.read().error')
  data=js('mleko.take.read()')
  assert data['hasTake'] and data['paired'] and data['moves']>=4 and not data['error'],data
  print('restored',data['message'],data['moves'])
  assert not data['playing'] and data['film']['ready']
  return data
 load()
 for w,h in [(390,844),(1280,720),(1440,900)]:
  page.set_viewport_size(dict(width=w,height=h));page.wait_for_timeout(100)
  snap('w'+str(w))
  assert js('document.documentElement.scrollWidth<=innerWidth'),w
 setup()
 page.click('#safeMute')
 assert js('mleko.take.read().safety.mute')
 js("safeLevel.value=31;safeLevel.dispatchEvent(new Event('input'))")
 assert js('mleko.transport.monitorOutput.state.level')==.31
 record()
 print('commit',js('mleko.take.read().committed'))
 snap('capture')
 out['minFrames']=js('mleko.take.read().committed')
 page.close(run_before_unload=False)
 load()
 assert not js('mleko.take.read().safety.mute')
 data=recover()
 assert data['frames']>=out['minFrames'] and 'portion' in data['message']
 out['interrupted']={k:data[k] for k in ['frames','moves','anchors','sampleRate']}
 key('play');wait('mleko.take.read().playFrame>400');key('stop')
 wav=download(lambda:key('wav'))
 with wave.open(str(wav)) as f:raw=f.readframes(f.getnframes())
 assert len(raw)==data['frames']*6 and any(raw)
 public=download(lambda:trace('movie'))
 assert inspect(public)==(['video','audio'],raw)
 page.click('#safeShare');assert js('mleko.take.read().safety.archive')
 private=download(lambda:trace('movie'))
 assert inspect(private)==(['video','audio','attachment'],raw)
 print('movies ok')
 out['recoveredMovie']={'public':public.stat().st_size,'archive':private.stat().st_size,'exactStereo':True}
 session=download(lambda:js("mleko.take.act('export')"))
 assert session.stat().st_size>len(raw)
 record();key('stop')
 wait("mleko.take.read().status==='ready' && !mleko.take.read().busy")
 orig=js('mleko.take.read()');score=js('mleko.source')
 assert not orig['error'] and orig['paired']
 js('mleko.transport.pause()')
 old=download(lambda:key('wav')).read_bytes()
 page.close()
 load()
 restored=recover()
 assert restored['frames']==orig['frames'] and restored['moves']==orig['moves'] and 'complete' in restored['message']
 assert download(lambda:key('wav')).read_bytes()==old
 assert js('mleko.take.sample(12).frame')==12
 page.click('#safeLibrary')
 assert download(lambda:page.click('#safeScore')).read_text()==score
 page.click('#safeUnload');page.click('#safeAccept')
 wait("!mleko.take.read().hasTake")
 page.click('#safeClose')
 print('score restored and take unloaded')
 out['completed']={'frames':orig['frames'],'moves':orig['moves'],'wavIdentical':True}
 assert not errors,errors
 (ROOT/'evidence/safeguard-recovery.json').write_text(json.dumps(out,indent=2)+'\n')
 print(json.dumps(out))
