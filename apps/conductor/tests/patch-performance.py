"""Author the fourth-pearl example through the UI and play its saved project."""
from io import BytesIO
from pathlib import Path
import json
import shutil
from zipfile import ZipFile

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
evidence.mkdir(exist_ok=True)
original = (root / 'Moire.mleko').read_text()
errors, network = [], []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
) as browser:
    p = browser.new_page(offline=True, viewport=dict(width=1360, height=920),
                         reduced_motion='no-preference', accept_downloads=True)
    p.set_default_timeout(35000)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
    p.on('request', lambda r: network.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    p.set_content((root / 'dist/Mleko.html').read_text())
    loaded = '() => window.mleko?.points?.length === 9 && !!mleko.modulation'
    p.wait_for_function(loaded)
    p.click('#patchOpen')
    p.select_option('[aria-label="Individual pearl"]', 'pearls[4].pulse')
    p.click('[data-out="pearls[4].pulse"]')
    p.click('#patchNew')
    expect(p.locator('#patchInitial')).to_have_value('pearls[4].pulse')
    p.fill('#patchName', 'four')
    p.get_by_role('button', name='Create signal', exact=True).click()

    def connect(a, b):
        p.click(f'[data-out="{a}"]')
        p.click(f'[data-in="{b}"]')
        expect(p.locator(f'path[data-from="{a}"][data-to="{b}"]')).to_have_count(1)

    connect('four', 'ring.morph')
    connect('spindle', 'ring.morph:entity')
    p.click('#patchMix')
    connect('four', 'ring.scatter')
    connect('four', 'backdrop.q13')
    text = p.locator('#moduleEditor').input_value()
    assert p.evaluate('mleko.source') == original
    assert 'let four : Signal = pearls[4].pulse' in text
    assert 'bind ring.morph(spindle) <- four' in text
    assert 'bind ring.scatter(shards) <- (strike * 0.85) + four' in text
    assert 'bind backdrop.q13 <- (0.08 + field.level + pearls.pulse * 1.6) + four' in text
    with p.expect_download() as save:
        p.click('#projectSave')
    data = Path(save.value.path()).read_bytes()
    with ZipFile(BytesIO(data)) as archive:
        assert archive.testzip() is None
        assert sorted(archive.namelist()) == ['Ice.mleko','Midway.mleko','Moire.mleko','Taffeta.mleko']
        for name in archive.namelist():
            assert archive.read(name) == (text.encode() if name == 'Moire.mleko' else (root/name).read_bytes())
    p.click('#moduleReset')
    p.click('#moduleClose')
    p.set_input_files('#file', dict(name='Moire-Four.zip', mimeType='application/zip', buffer=data))
    p.wait_for_function('t => mleko.source === t', arg=text)
    p.wait_for_function(loaded)
    check=p.evaluate('''() => {
      const e=mleko.engine, p=e.current;
      const frame=k=>e.modulate(0,{sideEnergy:0,midEnergy:1,level:0.1,correlation:1},[],k,0);
      const a=frame(4), b=frame(3);
      return {actor:p.swarm.forms[p.routes.morphTarget].model.name, key4:a.morph, key3:b.morph,
              scatter:a.scatter, lightBoost:a.milk.q13-b.milk.q13};
    }''')
    assert check['actor']=='Spindle' and check['key4']==1 and check['key3']==0
    assert check['scatter']==1 and abs(check['lightBoost']-1)<1e-6
    p.click('#patchOpen')
    p.click('[data-in="ring.morph"]')
    p.screenshot(path=evidence/'PatchFour.png')
    p.click('#moduleClose')
    p.evaluate('''() => {
        const original=mleko.engine.modulate;window.played=[];
        mleko.engine.modulate=(...args)=>{
            const m=original(...args);
            if(args[3] && m.key) window.played.push(m);
            return m
        }
    }''')
    p.frame_locator('#stage').locator('#play').focus()
    p.keyboard.press('4')
    p.wait_for_function("()=>played.some(m=>m.key===4 && m.scatter>0 && m.morph>0)")
    p.screenshot(path=evidence/'PatchStrike.png')
    assert not errors and not network,(errors,network)
    (root/'dist/Moire-Four.zip').write_bytes(data)
    print(json.dumps(dict(browser=browser.version,offline=True,manual=True,
                          reloaded=True,check=check,errors=errors,network=network),indent=2))
