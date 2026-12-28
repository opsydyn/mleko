"""Inject low quota estimates while retaining the actual worklet and file store."""
from pathlib import Path
import hashlib,json,shutil
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'dist/Carbon-Live.html').read_bytes()
url='https://safeguard.test/quota'
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which("chromium"),args=['--mute-audio']) as browser:
 page=browser.new_page(offline=True,viewport=dict(width=1280,height=800))
 errors=[]
 page.on('pageerror',lambda e: errors.append(str(e)))
 page.route(url,lambda r:r.fulfill(body=html,content_type='text/html'))
 page.add_init_script('''window.freeMiB=22;
    Object.defineProperty(navigator.storage,'estimate',{value:async()=>({usage:0, quota:freeMiB*1048576})});''')
 page.goto(url)
 js,wait=page.evaluate,page.wait_for_function
 wait("()=>window.mleko?.take && !mleko.take.read().busy && mleko.take.read().safety.available",timeout=60000)
 page.click('[data-take="record"] button')
 wait("mleko.take.read().error && !mleko.take.read().busy")
 blocked=js('mleko.take.read()')
 assert '32 MiB' in blocked['error'] and not blocked['hasTake'] and not blocked['safety']['recoveries'],blocked
 js('freeMiB=65')
 if page.locator('body[data-desk="perform"]').count():
  page.click('[data-desk-key="compose"] button')
 page.click('[data-trace-key="replay"] button')
 wait("mleko.trace.read().beat>1")
 page.click('[data-take="record"] button')
 wait("mleko.take.read().committed>11000")
 rec=js('mleko.take.read()')
 assert rec['safety']['deferred'] and rec['linked'] and rec['film']['recording'] and not rec['film'].get('live'),rec
 js('freeMiB=12')
 wait("mleko.take.read().status==='ready' && mleko.take.read().safety.recoveries===1",timeout=20000)
 js("mleko.transport.pause()")
 r=js('mleko.take.read()')
 assert r['hasTake'] and r['paired'] and r['film']['ready'] and not r['error'],r
 assert 'Stopped early' in page.inner_text('#safeAlert')
 if page.locator('#safeRack[hidden]').count():
  page.click('[data-desk-key="setup"] button')
 page.click('#safeLibrary')
 page.click('#safeUnload')
 page.click('#safeAccept')
 wait("!mleko.take.read().hasTake")
 page.locator('#safeList button').last.click()
 page.click('#safeCancel')
 assert js('mleko.take.read().safety.recoveries===1')
 page.locator('#safeList button').last.click()
 page.click('#safeAccept')
 wait("mleko.take.read().safety.recoveries===0")
 assert not errors,errors
 report=dict(playerSHA256=hashlib.sha256(html).hexdigest(),browser=browser.version,blockedAtMiB=22,deferredAtMiB=65,
  stoppedAtMiB=12,seconds=r['seconds'],paired=r['paired'],movieReadyToRender=r['film']['ready'],deletedWithConfirmation=True)
 (root/'evidence/safeguard-quota.json').write_text(json.dumps(report,indent=2)+'\n')
 print(report)
