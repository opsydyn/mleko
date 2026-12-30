"""Round-trip a large Longplay file through offline Chromium without storing audio."""
import hashlib
import json
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[1]
html = (root / 'dist/Carbon-Longplay.html').read_bytes()
base = (root / 'Port.mleko').read_text().replace('"Port"', '"Longplay"')
report = dict(playerSHA256=hashlib.sha256(html).hexdigest(),
              points=100_000, errors=[], requests=[])
url = 'https://longplay.test/Carbon-Longplay.html'

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    report['chromium'] = browser.version
    context = browser.new_context(offline=True, viewport=dict(width=1512, height=982),
                                  reduced_motion='reduce')
    page = context.new_page()
    page.set_default_timeout(60000)
    page.on('pageerror', lambda e: report['errors'].append(str(e.stack or e)))
    page.on('request', lambda r: report['requests'].append(r.url[:100])
            if r.url != url and not r.url.startswith(('blob:', 'data:')) else None)
    page.route(url, lambda route: route.fulfill(body=html, content_type='text/html'))
    state = page.locator('#ce-draft-state')

    def load():
        page.goto(url)
        page.wait_for_function('()=>window.mleko?.trace && mleko.stage.last && !mleko.busy')
        page.click('#edit')

    def ready():
        page.wait_for_function("()=>document.getElementById('ce-code').value.length>5000000")
        expect(page.locator('#ce-save')).to_be_enabled()
        expect(page.locator('#ce-highlight > *')).to_have_count(0)

    load()
    # Use a real File input. The original BOM and CRLF must survive both
    # textarea normalization and restoring the draft in a fresh document.
    report.update(page.evaluate(r"""async ([base,count])=>{
        const rows=Array.from({length:count},(_,i)=>
            '    gesture(mix.position, '+(i*1.234567890123)+'beat, '+((i%127)/127)+', linear)');
        const text='\ufeff'+base.replace('  }\n}',rows.join('\n')+'\n  }\n}').replaceAll('\n','\r\n');
        const file=new File([text],'Longplay.mleko',{type:'text/plain'});
        const transfer=new DataTransfer();
        transfer.items.add(file);
        const input=document.getElementById('ce-file');
        input.files=transfer.files;
        input.dispatchEvent(new Event('change'));
        const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
        return {sourceBytes:file.size,sourceLength:text.length,
          sourceSHA256:[...new Uint8Array(hash)].map(c=>c.toString(16).padStart(2,'0')).join('')};
    }""", [base, report['points']]))
    ready()
    expect(state).to_have_text('In memory')
    assert page.evaluate('()=>!localStorage.length && !sessionStorage.length')
    page.check('#ce-retain')
    expect(state).to_have_text('On device', timeout=30000)
    assert page.evaluate("""()=>Object.keys(localStorage)
        .some(k=>k.startsWith('mleko.carbon.draft.') && JSON.parse(localStorage[k]).ref)""")
    load()
    page.click('#ce-recover')
    ready()
    with page.expect_download() as save:
        page.click('#ce-save')
    result = save.value
    report['filename'] = result.suggested_filename
    report['exportSHA256'] = hashlib.sha256(result.path().read_bytes()).hexdigest()
    assert report['filename'] == 'Carbon-Longplay.mleko'
    assert report['exportSHA256'] == report['sourceSHA256']
    page.click('#ce-apply')
    assert page.evaluate('mleko.source.length') == report['sourceLength']
    assert page.evaluate('()=>!localStorage.length && !sessionStorage.length')
    page.wait_for_function("""()=>new Promise(resolve=>{
        const db=indexedDB.open('mleko.carbon.drafts');
        db.onsuccess=()=>{
            const read=db.result.transaction('drafts').objectStore('drafts').count();
            read.onsuccess=()=>{db.result.close();resolve(read.result===0);};
        };
    })""")
    report.update(reload=True, optIn=True, applied=True, draftCleared=True)
    assert not report['errors'] and not report['requests'], report

out = root / 'evidence'
out.mkdir(exist_ok=True)
(out / 'conductor-longplay-draft.json').write_text(json.dumps(report, indent=2)+'\n')
print(report)
