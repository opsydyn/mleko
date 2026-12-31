"""Round-trip a new Signal, indexed passage, free Milk port and instrument swap."""
from pathlib import Path
import json
import shutil
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
evidence.mkdir(exist_ok=True)
original=(root/'Moire.mleko').read_text()
errors,network=[],[]
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']
) as browser:
    p=browser.new_page(offline=True, reduced_motion='reduce', viewport=dict(width=1360,height=920))
    p.set_default_timeout(30000)
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('console',lambda m: errors.append(m.text[:250]) if m.type=='error' else None)
    p.on('request',lambda r: network.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    p.set_content((root/'dist/Mleko.html').read_text())
    p.wait_for_function('() => window.mleko?.points?.length === 9')
    p.evaluate('window.originalPlan=mleko.engine.current; void 0')
    def connect(a,b):
        p.click(f'[data-out="{a}"]')
        p.click(f'[data-in="{b}"]')
    def wire(a,b):
        return p.locator(f'path[data-from="{a}"][data-to="{b}"]')
    def score():
        return p.locator('#moduleEditor').input_value()
    p.click('#patchOpen')
    assert p.locator('#patchCables path[data-from]').count()==22
    p.click('#patchExpand')
    p.click('#patchNew')
    p.fill('#patchName','glow')
    p.fill('#patchInitial','field.midEnergy * 0.25')
    p.get_by_role('button',name='Create signal',exact=True).click()
    expect(wire('field.midEnergy','glow')).to_have_count(1)
    p.click('#patchMix')
    connect('glow','ring.bend')
    expect(wire('glow','ring.bend')).to_have_count(1)
    expect(wire('lift','ring.bend')).to_have_count(1)
    assert 'bind ring.bend <- (lift * 0.85 + pearls.pulse * 0.42) + glow' in score()
    p.click('#patchBack')
    expect(wire('glow','ring.bend')).to_have_count(0)
    p.click('#patchForward')
    p.click('#patchReplace')
    old=score()
    connect('glow','width')
    assert score()==old
    expect(p.locator('#patchHint')).to_contain_text('forward reference')
    p.select_option('[aria-label="Individual pearl"]','pearls[4].pulse')
    p.select_option('[aria-label="Free Milk register"]','backdrop.q17')
    connect('pearls[4].pulse','backdrop.q17')
    expect(wire('pearls[4].pulse','backdrop.q17')).to_have_count(1)
    p.click('#patchDisconnect')
    expect(wire('pearls[4].pulse','backdrop.q17')).to_have_count(0)
    p.click('#patchBack')
    expect(wire('pearls[4].pulse','backdrop.q17')).to_have_count(1)
    p.click('[data-in="ring.scatter"]')
    coef=p.locator('#patchDetails input[type="number"]')
    coef.fill('0.52')
    coef.press('Enter')
    assert 'ring.scatter(shards) <- strike * 0.52' in score()
    p.select_option('#patchDetails select[aria-label^="Replace source"]','field.level')
    assert 'ring.scatter(shards) <- field.level * 0.52' in score()
    p.screenshot(path=evidence/'PatchMix.png')
    p.click('[data-instrument="stage"]')
    p.select_option('#patchSwap','Lacquer.mleko')
    assert 'import stage from "./Lacquer.mleko" with (lines: 64)' in score()
    assert p.evaluate('mleko.engine.current===originalPlan')
    expected=score()
    p.click('#moduleApply')
    p.wait_for_function('src=>mleko.source===src',arg=expected)
    values=p.evaluate('''() => {
      const e=mleko.engine,p=e.current;
      const frame=e.modulate(0,{sideEnergy:0,midEnergy:1,level:0.5,correlation:1},[],4,0);
      return [p.rows,p.repeats,p.routes.targets.length,frame.milk.q17,frame.scatter];
    }''')
    assert values==[64,3,9,1,0.26], values
    p.click('#moduleUndo')
    assert p.evaluate('mleko.source')==original
    p.click('#patchExpand')
    p.click('#patchPlus')
    before=p.locator('#patchFit').inner_text()
    p.click('#patchMinus')
    assert p.locator('#patchFit').inner_text()!=before
    p.click('#patchArrange')
    card=p.locator('[data-node="signal:width"] .nodeHead')
    bounds=card.bounding_box()
    d=wire('field.sideEnergy','width').get_attribute('d')
    x,y=bounds['x']+16,bounds['y']+12
    p.mouse.move(x,y)
    p.mouse.down()
    p.mouse.move(x-34,y+10,steps=6)
    p.mouse.up()
    assert wire('field.sideEnergy','width').get_attribute('d')!=d
    p.click('#patchArrange')
    assert abs(card.bounding_box()['x']-bounds['x'])<1
    assert p.evaluate('mleko.source')==original
    for w in [320,375,390,412,450,512,570,720,790,791,800,860,900,960,971,980,1024,1100,1199,1200,1211,1360]:
        p.set_viewport_size(dict(width=w,height=828))
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), w
        if w==390:
            p.click('[data-jump="0"]')
            p.click('[data-out="pearls.beat"]')
            p.click('[data-jump="2"]')
            p.click('[data-in="ring.ripple"]')
            expect(wire('pearls.beat', 'ring.ripple')).to_have_count(1)
            assert 'bind ring.ripple <- pearls.beat' in score()
            p.screenshot(path=evidence/'PatchPhone.png')
            p.click('#patchBack')
            assert score()==original
            p.click('#patchAll')
    assert not errors and not network,(errors,network)
    print(json.dumps(dict(browser=browser.version,offline=True,mix=True,undo=True,newSignal=True,
                          indexedPulse=True,swap=True,disconnect=True,layout=True,wasm=values,
                          errors=errors,network=network),indent=2))
