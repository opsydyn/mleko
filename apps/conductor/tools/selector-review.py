"""Compare the real Scenes selectors at the same desktop width and pixel density."""
from base64 import b64encode
from pathlib import Path
import shutil
import sys
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
out = root / 'evidence'
out.mkdir(exist_ok=True)
before = Path(sys.argv[1])
after = root / 'dist/Carbon-Conductor.html'
captures = []
errors = []
with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which('chromium'), args=['--mute-audio']) as browser:
    for player in (before, after):
        page = browser.new_page(offline=True,viewport=dict(width=1512,height=982),
                                device_scale_factor=2,reduced_motion='reduce')
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: errors.append(r.url[:90]))
        page.set_content(player.read_text())
        page.wait_for_function("""()=>document.body.classList.contains('withHardware') &&
            window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)""",timeout=60000)
        page.click('#edit')
        page.click('.ce-tabs [data-view=scenes]')
        page.mouse.move(0,0)
        page.wait_for_function("()=>document.querySelector('#studio').dataset.panel==='scenes'")
        page.wait_for_timeout(160)
        bar = page.locator('#studio .ce-tabs')
        box = bar.bounding_box()
        captures.append((box['width'], box['height'], b64encode(bar.screenshot()).decode()))
        page.close()
    assert not errors,errors
    assert captures[0][0]==captures[1][0]
    sections = []
    for (width,height,image),label in zip(captures,['Patchbay','Effect Knobs']):
        sections.append(f'<section><h2>{label}<span>{height:g} px</span></h2>'
                        f'<img alt="{label} score selector" width="{width:g}" height="{height:g}" '
                        f'src="data:image/png;base64,{image}"></section>')
    review = browser.new_page(offline=True,viewport=dict(width=int(width)+64,height=500),device_scale_factor=2)
    review.set_content("""<!doctype html><meta charset="utf-8"><title>Conductor · Score selector</title>
    <style>
    *{box-sizing:border-box}
    body{margin:0;background:#070d19;color:#fff2df;font-family:Arial,sans-serif}
    main{padding:24px 32px 28px}section+section{margin-top:24px}
    h2{margin:0 0 10px;font-size:17px;letter-spacing:-.35px;display:flex;align-items:baseline;gap:13px}
    h2:after{content:"";height:1px;background:#273449;align-self:center;flex:1}
    h2 span{font:normal 12px 'Liberation Mono',monospace;color:#a6b6cc;order:1}
    section+section h2{color:#91efd1}
    img{display:block;outline:1px solid #293347;border-radius:4px}
    </style><main>"""+''.join(sections)+'</main>')
    review.locator('main').screenshot(path=out/'ConductorSelectorReview.png')
    print('Captured current and proposed selectors', [c[:2] for c in captures])
