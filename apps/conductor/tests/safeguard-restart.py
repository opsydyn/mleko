"""Close Chromium during REC and reopen with the same fresh, private test profile."""
import hashlib,json,shutil,tempfile,wave
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
html=(ROOT/'dist/Carbon-Live.html').read_bytes()
url='https://restart.test/safeguard'
out=dict(playerSHA256=hashlib.sha256(html).hexdigest())
errors=[]
ram=Path('/dev/shm')
with tempfile.TemporaryDirectory(dir=ram if ram.is_dir() and shutil.disk_usage(ram).free>512*2**20 else None) as home,sync_playwright() as pw:
 def launch():
  ctx=pw.chromium.launch_persistent_context(home,executable_path=shutil.which('chromium'),
            offline=True,args=['--mute-audio'],viewport=dict(width=1280,height=820))
  page=ctx.pages[0]
  page.route(url,lambda r:r.fulfill(body=html,content_type='text/html'))
  page.on('pageerror',lambda exc:errors.append(str(exc)))
  page.goto(url)
  page.wait_for_function('()=>window.mleko?.take && !mleko.take.read().busy && mleko.take.read().safety.available',timeout=65000)
  return ctx,page
 ctx,p=launch()
 assert not p.evaluate('mleko.take.read().safety.recoveries')
 out['chromium']=ctx.browser.version
 if p.locator('body[data-desk="perform"]').count():
  p.click('[data-desk-key="compose"] button')
 p.click('[data-trace-key="live"] button')
 p.click('[data-trace-key="replay"] button')
 p.wait_for_function('mleko.trace.read().beat>1')
 p.click('[data-take="record"] button')
 p.wait_for_function("mleko.take.read().status==='recording'")
 p.evaluate("()=>{traceTouch.value=865;traceTouch.dispatchEvent(new Event('input',{bubbles:true}))}")
 p.wait_for_function('mleko.take.read().committed>mleko.take.read().sampleRate*2')
 out['committed']=p.evaluate('mleko.take.read().committed')
 print('Closing while recording',out['committed'])
 ctx.close()
 ctx,p=launch()
 assert p.evaluate('mleko.take.read().safety.recoveries===1')
 if p.locator('#safeRack[hidden]').count():
  p.click('[data-desk-key="setup"] button')
 p.click('#safeLibrary')
 p.locator('#safeList button').first.click()
 p.click('#safeAccept')
 p.wait_for_function("!safeDialog.open && mleko.take.read().hasTake")
 r=p.evaluate('mleko.take.read()')
 assert r['frames']>=out['committed'] and r['moves']==1 and r['film']['ready'] and not r['playing'] and 'portion' in r['message'],r
 with p.expect_download() as job:p.click('[data-take="wav"] button')
 with wave.open(str(job.value.path())) as audio:
  assert audio.getnframes()==r['frames'] and any(audio.readframes(r['frames']))
 out.update(recovered=r['frames'],rate=r['sampleRate'],savedMoves=r['moves'],stageReady=r['film']['ready'],paused=not r['playing'])
 ctx.close()
 assert not errors,errors
 (ROOT/'evidence/safeguard-restart.json').write_text(json.dumps(out,indent=2)+'\n')
 print(out)
