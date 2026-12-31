"""Build, edit, play, export and reload a new sculpture in the offline editor."""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile
import json
import shutil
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
    p = browser.new_page(offline=True, viewport=dict(width=1360,height=920),
                         reduced_motion='no-preference', accept_downloads=True)
    p.set_default_timeout(90000)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
    p.on('request', lambda r: network.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    p.set_content((root / 'dist/Mleko.html').read_text())
    loaded = '() => window.mleko?.points?.length === 9 && !!mleko.modulation'
    p.wait_for_function(loaded)
    p.evaluate('window.binary=mleko.engine.wasm; window.running=mleko.engine.current; void 0')
    source = p.locator('#moduleEditor')
    panel = p.locator('#sceneInspector')

    def at(title):
        return panel.locator('[aria-label="'+title+'"]')

    def number(title, value):
        at(title).fill(str(value))
        at(title).press('Enter')
        expect(at(title)).to_have_value(str(value))

    def pose():
        expect(p.locator('#sceneBlocked')).to_be_hidden()
        expect(p.locator('#sceneGlError')).to_be_hidden()
        return json.loads(p.locator('#scenePreview').get_attribute('data-pose'))

    def seek(beat):
        p.locator('#sceneSeek').evaluate('''(n,value)=>{
          n.value=value; n.dispatchEvent(new Event('input',{bubbles:true}))
        }''', beat)
        return pose()

    def snap(name):
        p.mouse.move(1,1)
        p.screenshot(path=evidence/(name+'.png'))

    p.click('#patchOpen')
    p.click('#sceneMode')
    original_pose = pose()
    assert original_pose['kind']=='morph' and original_pose['abstract']>.95
    snap('Scene')
    p.click('#sceneNew')
    at('Entity name').fill('Aurora')
    panel.get_by_role('button',name='Create',exact=True).click()
    assert pose()['from']=='aurora' and pose()['parts']==192
    snap('SceneAurora')
    p.click('[data-part="7"]')
    at('Color').select_option('gold')
    expect(at('Color')).to_have_value('gold')
    p.click('#patchCode')
    assert p.locator('#moduleName').inner_text()=='Midway.mleko'
    selected=source.evaluate('e=>e.value.slice(e.selectionStart,e.selectionEnd)')
    assert 'sphere(at: [r,0,0]' in selected and 'color: gold' in selected
    snap('SceneCode')
    edited=source.input_value().replace('scale: 0.085+0.058*pulse','scale: 0.096+0.058*pulse')
    assert edited!=source.input_value()
    source.fill(edited)
    p.click('#sceneMode')
    expect(at('Scale')).to_have_value('0.096+0.058*pulse')
    snap('SceneSphere')
    # A morph in the buildup adds the actor to the linked cast.
    p.click('#sceneAddCue')
    at('Cue section').select_option('buildup')
    expect(at('Cue entity')).to_have_value('aurora')
    at('New duration').fill('3')
    at('Insert cue').click()
    assert pose()['to']=='aurora',pose()
    number('Twist','0.65')
    number('Abstract','0.15')
    assert pose()['from']=='spindle'
    snap('SceneMorph')
    # Author an extra burst and return on the breakdown.
    p.click('#sceneAddCue')
    at('Cue section').select_option('breakdown')
    at('Cue kind').select_option('explode')
    at('Cue entity').select_option('shards')
    at('New count').fill('184')
    at('New spread').fill('1.25')
    at('Return entity').select_option('aurora')
    at('Return duration').fill('4')
    at('Insert cue').click()
    number('Abstract','0.07')
    burst=seek(7)
    assert burst['count']==184 and burst['member']=='shards' and burst['flight']==.875,burst
    snap('SceneSwarm')
    p.click('[data-lane="breakdown"] [data-cue="3"]')
    returning=seek(10)
    assert returning['kind']=='reassemble' and returning['to']=='aurora' and returning['flight']==.5
    seek(11.45)
    snap('SceneReturn')
    p.click('#patchCode')
    scene=source.input_value()
    assert 'entity Aurora {' in scene and 'morph(aurora, over: 3beat, twist: 0.65, abstract: 0.15)' in scene
    assert 'explode(into: shards, over: 2beat, count: 184, spread: 1.25, abstract: 0.07)' in scene
    assert 'reassemble(aurora, over: 4beat)' in scene
    p.click('#patchMode')
    p.click('[data-out="aurora"]')
    p.click('[data-in="ring.morph:entity"]')
    p.select_option('[aria-label="Individual pearl"]','pearls[4].pulse')
    p.click('[data-out="pearls[4].pulse"]')
    p.click('[data-in="ring.morph"]')
    entry=source.input_value()
    assert 'bind ring.morph(aurora) <- pearls[4].pulse' in entry
    assert p.evaluate('mleko.engine.current===running && mleko.source===mleko.scores.Moire')
    snap('ScenePatch')
    with p.expect_download() as save:
        p.click('#projectSave')
    data=Path(save.value.path()).read_bytes()
    with ZipFile(BytesIO(data)) as archive:
        assert archive.testzip() is None
        assert sorted(archive.namelist()) == ['Ice.mleko','Midway.mleko','Moire.mleko','Taffeta.mleko']
        for name in archive.namelist():
            assert archive.read(name)==({'Midway.mleko':scene.encode(),'Moire.mleko':entry.encode()}.get(name,(root/name).read_bytes()))
    # Persist the actual browser download after validating all four files.
    (root/'dist/Moire-Aurora.zip').write_bytes(data)
    p.click('#moduleApply')
    p.wait_for_function('t=>mleko.source===t',arg=entry)
    def verify():
        result=p.evaluate('''() => {
          const e=mleko.engine,p=e.current;
          const frame=k=>e.modulate(0,{sideEnergy:0,midEnergy:1,level:0.1,correlation:1},[],k,0);
          const actor=p.swarm.forms[p.routes.morphTarget].model, sections=p.swarm.timeline.reactions;
          return {name:actor.name,parts:actor.parts,key4:frame(4).morph,key3:frame(3).morph,
            buildup:sections.buildup.length,breakdown:sections.breakdown.length,
            members:sections.breakdown.cues[2].flock.count,
            returns:sections.breakdown.cues[3].to===p.routes.morphTarget,
            sameModule:e.wasm===binary, original:mleko.scores.Midway.indexOf('entity Aurora')<0}
        }''')
        assert result==dict(name='Aurora',parts=192,key4=1,key3=0,buildup=8,breakdown=12,
                            members=184,returns=True,sameModule=True,original=True),result
        return result
    verified=verify()
    p.click('#moduleClose')
    p.click('[data-score=Ice]')
    p.set_input_files('#file',dict(name='Moire-Aurora.zip',mimeType='application/zip',buffer=data))
    p.wait_for_function('t=>mleko.source===t',arg=entry)
    p.wait_for_function(loaded)
    assert verify()==verified
    p.click('#patchOpen')
    p.click('#sceneMode')
    p.click('[data-actor="aurora"]')
    assert pose()['parts']==192
    p.click('#moduleClose')
    stage=p.frame_locator('#stage')
    # Wait for the resized software WebGL surface to finish its first paint.
    expect(stage.locator('#usePearls')).to_have_attribute('aria-pressed','true')
    stage.locator('#play').focus()
    p.wait_for_function("() => document.activeElement===document.querySelector('#stage')")
    p.evaluate('''async () => {
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const original=mleko.engine.modulate;window.played=[];
        mleko.engine.modulate=(...args)=>{
            const m=original(...args);
            if(args[3])window.played.push([args[3],args[4],m.key,m.morph]);
            return m
        }
    }''')
    p.keyboard.press('4')
    try:
        p.wait_for_function("()=>played.some(([k,age,id,m])=>k===4 && m>0)",timeout=14000)
    except Exception as error:
        raise AssertionError((p.evaluate('played.slice(0,6)'),errors)) from error
    snap('SceneStage')
    assert not errors and not network,(errors,network)
    print(json.dumps(dict(browser=browser.version,offline=True,roundTrip=True,zip=True,keypress=True,
                          applied=verified,burst=burst,returning=returning,errors=errors,network=network),indent=2))
