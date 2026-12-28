from pathlib import Path
import json
import shutil
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
errors=[]
labels=["Motion","Original","Mix 0%","Mix 50%","Mix 100%","Swarm","Source","Stage","Takes","No matches","Mobile"]
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which("chromium"),args=['--mute-audio']) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1380,height=900))
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.set_content((root/'dist/Refrain-Guide.html').read_text())
    p.wait_for_function('()=>document.images.length===11&&[...document.images].every(i=>i.complete&&i.naturalWidth)')
    for label in labels:
        expect(p.locator('[aria-pressed=true]')).to_have_text(label)
        expect(p.locator('article:visible')).to_have_count(1)
        p.keyboard.press('ArrowRight')
    p.get_by_role('button',name='Stage',exact=True).click()
    expect(p.locator('article:visible h2')).to_have_text('The live composite')
    p.keyboard.press('ArrowLeft')
    expect(p.locator('article:visible h2')).to_have_text('Write the rule')
    for w in [390,768,1024,1440]:
        p.set_viewport_size(dict(width=w,height=880))
        for label in labels:
            p.get_by_role('button', name=label,exact=True).click()
            assert p.evaluate("document.body.scrollWidth <= innerWidth+1"),(label,w)
    assert not errors,errors
    print(json.dumps(dict(slides=labels, decoded=True,browserErrors=errors),indent=2))

