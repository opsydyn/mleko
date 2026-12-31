"""Linked track rotation, replay, session, recovery and local WAV paging."""
from pathlib import Path
import tempfile,hashlib,subprocess,json,shutil,wave,os,math
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
html=(ROOT/'dist/Carbon-Live.html').read_bytes()
url='https://continuous.test/local'
errors=[]
out=dict(playerSHA256=hashlib.sha256(html).hexdigest(),offline=True)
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
  if page.locator('body[data-desk="perform"]').count():
   page.click('[data-desk-key="compose"] button')
   page.wait_for_selector('#traceRack',state='visible')
  print('ready',js('mleko.take.read().safety'))
  assert js('mleko.take.read().safety.available')
 def snap(key):
  if os.environ.get('SHOTS'):page.screenshot(path=Path(os.environ['SHOTS'])/(key+'.png'))
 def key(k):page.click('[data-take="'+k+'"] button')
 def trace(k):page.click('[data-trace-key="'+k+'"] button')
 def download(fn):
  with page.expect_download(timeout=60000) as ev:fn()
  file=ev.value
  name=work/file.suggested_filename;file.save_as(name)
  return name
 def drop(i,name,seconds=6):
  js('''([deck,name,seconds])=>{
   const n=48000*seconds,len=n*4,b=new ArrayBuffer(len+44),d=new DataView(b);
   const str=(i,s)=>[...s].forEach((v,k)=>d.setUint8(i+k,v.charCodeAt(0)));
   const n32=(i,x)=>d.setUint32(i,x,true),n16=(i,x)=>d.setUint16(i,x,true);
   str(0,'RIFF');n32(4,len+36);str(8,'WAVEfmt ');n32(16,16);n16(20,1);n16(22,2);
   n32(24,48000);n32(28,192000);n16(32,4);n16(34,16);str(36,'data');n32(40,len);
   for(let i=0;i<n;i++){
     n16(44+4*i,6000*Math.sin(i*.029)+((i%24000)<55?12000:0));
     n16(46+4*i,6000*Math.sin(i*.027)+((i%24000)<55?12000:0));
   }
   const dataTransfer=new DataTransfer();
   dataTransfer.items.add(new File([n?b:'bad'],name+'.wav',{type:'audio/wav'}));
   document.dispatchEvent(new DragEvent('drop',{dataTransfer,clientX:deck?innerWidth-1:0}));
  }''',[i,name,seconds])
 def settled():
  wait("!mleko.busy",timeout=60000)
  print(js("[mleko.deck(0).name,mleko.deck(1).name,notice.innerText,mleko.take.setList()]"))
 def touch(v):
  js('''v=>{const el=document.querySelector('#traceTouch');el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))}''',v)
 def play(i):
  js('i=>mleko.transport.play(i)',i);page.wait_for_timeout(265)
 def pause(i):
  js('i=>mleko.transport.pause(i)',i);page.wait_for_timeout(255)
 def swap(i,name,seconds=6):
  wait("mleko.transport.canReplaceIdle("+str(i)+")",timeout=5000)
  begin=js('i=>[mleko.transport.state(i).time,mleko.transport.stats]',1-i)
  drop(i,name,seconds);settled()
  assert js('i=>mleko.deck(i).name',i)==name
  end=js('i=>[mleko.transport.state(i).time,mleko.transport.stats]',1-i)
  print('survivor',begin[0],end)
  assert end[0]>begin[0]
  for k in ['misses','launches']:assert end[1][k]==begin[1][k],k
  return dict(start=begin[0],end=end[0],stats=end[1])
 def record():
  if not os.getenv('LIVE'):trace('live')
  play(0)
  key('record')
  wait("mleko.take.read().status==='recording' || mleko.take.read().error")
  assert js("!!mleko.take.captureToken"),js('mleko.take.read()')
 load()
 if os.getenv('RACES'):
  record()
  wait("mleko.transport.canReplaceIdle(1)")
  # Start the old deck while its successor is still being prepared.
  drop(1,'Late',14)
  assert js('mleko.busy')
  play(1);settled()
  assert js("mleko.deck(1).name==='Last Ride' && mleko.take.setList().length===2 && mleko.transport.state(1).playing")
  out['restartedWhilePreparing']=True
  pause(1)
  wait("mleko.transport.canReplaceIdle(1)")
  drop(1,'Superseded',14)
  assert js('mleko.busy')
  drop(1,'Selected',3);settled()
  assert js("mleko.imports[1].superseded>0 && mleko.deck(1).name==='Selected' && mleko.take.setList().length===3")
  out['superseded']=True
  for w,h in [(390,844),(1280,720),(1440,900)]:
   page.set_viewport_size(dict(width=w,height=h));page.wait_for_timeout(120)
   assert js('document.documentElement.scrollWidth<=innerWidth'),w
  out['viewportWidths']=[390,1280,1440]
  drop(1,'Cancelled',18)
  assert js('mleko.busy')
  key('stop')
  wait("mleko.take.read().status==='ready' && !mleko.busy")
  assert js("mleko.deck(1).name==='Selected' && mleko.take.setList().length===3")
  out['stopWhilePreparing']=True
  out['list']=js('mleko.take.setList()')
  assert not errors,errors
  Path(os.environ.get('REPORT','evidence/continuous-races.json')).write_text(json.dumps(out,indent=2)+'\n')
  print('races passed')
  raise SystemExit(0)
 drop(0,'Source A',18);settled()
 record()
 touch(37);page.wait_for_timeout(150)
 drop(0,'Blocked');settled()
 assert js("mleko.deck(0).name==='Source A' && mleko.take.setList().length===2")
 play(1);touch(64);pause(0)
 drop(0,'Invalid',0);settled()
 assert js("mleko.deck(0).name==='Source A' && mleko.take.setList().length===2")
 out['AtoB']=swap(0,'Copper',50 if os.getenv('LONG') else 14)
 touch(28);page.wait_for_timeout(290)
 snap('capture')
 play(0);touch(89);pause(1)
 out['BtoC']=swap(1,'Next',8)
 touch(67);page.wait_for_timeout(520)
 wait('mleko.take.read().committed>mleko.take.setList().at(-1).frame+3500',timeout=8000)
 if os.getenv('CRASH'):
  page.close(run_before_unload=False)
  load()
  if page.locator('#safeRack[hidden]').count():page.click('[data-desk-key="setup"] button')
  page.click('#safeLibrary');wait("document.querySelector('#safeList button')")
  page.locator('#safeList button').first.click();page.click('#safeAccept')
  wait('!safeDialog.open || !!mleko.take.read().error')
 else:
  key('stop')
  wait("mleko.take.read().status==='ready' && !mleko.take.read().busy",timeout=55000)
  js('mleko.transport.pause()')
 data=js('mleko.take.read()')
 print('take',data)
 assert data['paired'] and data['moves']>=4 and not data['error'],data
 assert data['film']['ready']
 out['take']={k:data[k] for k in ['frames','moves','anchors','sampleRate','film','clockAdjustments']}
 out['list']=js('mleko.take.setList()')
 assert [e['name'] for e in out['list']]==['Source A','Last Ride','Copper','Next']
 assert 0<out['list'][2]['frame']<out['list'][3]['frame']<data['frames']
 def shot():
  return js('''()=>mleko.take.setList().map(e=>{
   const row=mleko.take.sample(Math.min(mleko.take.read().frames-1,e.frame+2205));
   const shot=mleko.take.cinema.shot(row);
   return {frame:row.frame,beat:row.beat,grid:shot.gridIndex,leader:shot.leader}
  })''')
 out['shots']=shot()
 print('shots',out['shots'])
 assert out['shots'][2]['grid']==1 and out['shots'][3]['grid']==2
 page.click('#setOpen');snap('list')
 page.locator('#setRows li').nth(2).locator('button').first.click()
 assert js('mleko.take.read().playFrame')==out['list'][2]['frame']
 js('mleko.take.seek(0)')
 key('play');wait('mleko.take.read().playFrame>400')
 js('()=>mleko.take.seek(mleko.take.setList().at(-1).frame)')
 wait('mleko.take.read().playFrame>mleko.take.setList().at(-1).frame')
 key('stop')
 wav=download(lambda:key('wav'))
 with wave.open(str(wav)) as f:raw=f.readframes(f.getnframes())
 assert len(raw)==data['frames']*6 and any(raw)
 out['pcm']=hashlib.sha256(raw).hexdigest()
 if os.getenv('LIVE') or os.getenv('MOVIE'):
  public=download(lambda:trace('movie'))
  assert inspect(public)==(['video','audio'],raw)
  out['movieExactStereo']=True
  expected=math.ceil(data['frames']*60/data['sampleRate'])
  if os.getenv('LIVE'):
   live=data['film']['live']
   assert live['status']=='ready' and live['encoded']==live['scheduled']==live['written']==expected and live['queued']==0,live
  info=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v','-show_packets','-show_streams','-of','json',public]))
  track=info['streams'][0]
  assert (track['width'],track['height'])==(1920,1080)
  packets=info['packets']
  assert len(packets)==expected
  assert all(f['pts']==round(i*1e6/60) for i,f in enumerate(packets))
  out['video']=dict(width=track['width'],height=track['height'],frames=expected,clockHz=60,codec=track['codec_name'],exactPTS=True)
  print('movie verified',out['video'])
 if not os.getenv('CRASH'):
  session=download(lambda:js("mleko.take.act('export')"))
  out['sessionBytes']=session.stat().st_size
  print('session',out['sessionBytes'])
  page.close()
  load()
  handle=page.locator('input[accept*="mleko-session"]').first
  handle.set_input_files(session)
  if page.is_visible('#takeConfirm'):key('confirm')
  wait("mleko.take.read().hasTake || mleko.take.read().error",timeout=45000)
  wait('!mleko.take.read().busy')
  assert js('mleko.take.setList()')==out['list'] and shot()==out['shots'],js('mleko.take.read()')
  assert download(lambda:key('wav')).read_bytes()[44:]==raw
  original=download(lambda:js("mleko.take.act('track',0)"))
  assert original.stat().st_size==18*48000*4+44
  out['originalBytes']=original.stat().st_size
  print('session verified')
 if os.getenv('LONG'):
  assert js('mleko.deck(0).pages.size>0')
  def cache():
   return js('({source:mleko.deck(0).pages,stems:mleko.deck(0).tiles,total:mleko.memory.decks[0]})')
  out['primed']=cache();print(out['primed'])
  assert out['primed']['source']['misses']==0 and out['primed']['stems']['misses']==0
  js("mleko.transport.seek(0,0)")
  play(0);page.wait_for_timeout(7600)
  out['stream']=cache();print(out['stream'])
  assert out['stream']['source']['misses']==0 and out['stream']['stems']['misses']==0
  js('mleko.transport.seek(0,39)')
  page.wait_for_timeout(1200)
  assert js('mleko.transport.state(0).time>39')
  out['seek']=cache();print('seek',out['seek'])
  assert out['seek']['source']['pcmBytes']<=6144000
  assert out['stream']['stems']['prefetched']>0
  assert out['stream']['total']['stemBytes']<=7569408+1712
  out['afterSeekStats']=js('mleko.transport.stats')
 assert not errors,errors
 Path(os.environ.get('REPORT','evidence/continuous.json')).write_text(json.dumps(out,indent=2)+'\n')
