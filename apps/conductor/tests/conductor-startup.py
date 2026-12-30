"""Block the first refill after Play. The Web Audio clock keeps running."""
import hashlib, json, shutil, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html = (root / 'dist/Carbon-Conductor.html').read_bytes()
errors = []
with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which('chromium'), args=['--mute-audio']) as browser:
    page = browser.new_page(offline=True, reduced_motion='reduce')
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url[:80]))
    page.set_content(html.decode())
    page.wait_for_function('()=>window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)')
    page.click('#deck1 .hwLead button')
    page.evaluate((root / 'tests/conductor-observer.js').read_text())
    report = page.evaluate("""async()=>{
      const t=mleko.transport;
      if(!await t.play())throw Error('Play failed');
      const before=t.stats, then=performance.now(), start=runningTime();
      while(performance.now()-then < 310){}
      const elapsedMs=performance.now()-then, audioMs=(runningTime()-start)*1000;
      await new Promise(done=>setTimeout(done,2100));
      return {before,elapsedMs,audioMs,...(await finish())};
    }""")
    report.update(chromium=browser.version, playerSHA256=hashlib.sha256(html).hexdigest(), errors=errors)
print({k:report[k] for k in ('before','elapsedMs','audioMs','late','gaps','stats','issues')})
path = Path(sys.argv[1]) if len(sys.argv)>1 else root/'evidence/conductor-startup.json'
path.write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
assert not errors and not report['issues'] and report['audioMs']>260
assert report['late']==report['trims']==report['gaps']==report['stats']['misses']==0
assert report['starts']==report['ended'] and not report['postPauseQueued']
