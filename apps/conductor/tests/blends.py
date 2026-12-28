"""Offline end-to-end editing and transport checks on the packed score."""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright, expect
import json
import shutil

root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
evidence.mkdir(exist_ok=True)
original = (root / 'Cascade.mleko').read_text()
errors, requests, checks = [], [], {}
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
) as browser:
    p = browser.new_page(offline=True, viewport=dict(width=1440, height=960),
                         reduced_motion='no-preference', accept_downloads=True)
    p.set_default_timeout(50000)
    expect.set_options(timeout=25000)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
    p.on('request', lambda r: requests.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    p.set_content((root / 'dist/Cascade.html').read_text())
    loaded = '() => window.mleko?.points?.length === 9 && !!mleko.modulation'
    wait, ev, find = p.wait_for_function, p.evaluate, p.locator
    wait(loaded)
    ev('window.originalPlan=mleko.engine.current; void 0')
    click = lambda name: find('#'+name).click()
    editor = find('#moduleEditor')
    pins = find('#blPins .blPin')

    def check_time(t):
        wait('t=>!!mleko.modulation && Math.abs(mleko.genre.position-t)<0.00001', arg=t)
        return ev('mleko.modulation.weights')

    def snap(name):
        p.mouse.move(2, 2)
        p.wait_for_timeout(450)
        p.screenshot(path=evidence / ('Blend'+name+'.png'))

    def number(id, value):
        control = find('#'+id)
        control.fill(str(value))
        control.press('Tab')

    def export(text):
        with p.expect_download() as downloaded:
            click('projectSave')
        blob = Path(downloaded.value.path()).read_bytes()
        with ZipFile(BytesIO(blob)) as archive:
            assert archive.testzip() is None
            assert sorted(archive.namelist()) == ['Cascade.mleko','Ice.mleko','Spectrum.mleko','Taffeta.mleko']
            for name in archive.namelist():
                assert archive.read(name) == (text.encode() if name == 'Cascade.mleko' else (root / name).read_bytes())
        return blob

    click('blendOpen')
    expect(pins).to_have_count(5)
    expect(find('#blSpans button')).to_have_count(3)
    checks['sections'] = ev('mleko.engine.styleSections()')
    (root/'dist/Cascade.zip').write_bytes(export(original))
    pins.nth(1).click()
    checks['build'] = check_time(6)
    assert checks['build']['trance'] > .5
    snap('Timeline')
    find('[data-bl-rule="drop"]').click()
    checks['drop'] = check_time(14.32)
    assert checks['drop']['metal'] > .64, checks['drop']
    snap('Drop')
    assert ev('mleko.engine.current===originalPlan')
    # A reaction is a draft. Only explicit audition borrows it for the stage.
    number('blValueMetal', 0)
    expect(find('#moduleApply')).to_be_enabled()
    assert ev('mleko.modulation.weights.metal') > .64
    click('blendAudition')
    wait('mleko.modulation.weights.techno>.89')
    assert ev('mleko.engine.current===originalPlan')
    snap('Preview')
    click('blSource')
    wait('mleko.modulation.weights.metal>.64')
    assert editor.evaluate("e=>e.value.slice(e.selectionStart,e.selectionEnd)").startswith('on drop mix(')
    draft = editor.input_value()
    assert draft == original.replace('metal: 72','metal: 0')
    typed = draft.replace('attack: 0beat','attack: 1.25beat').replace('at 6s','at 7s')
    editor.fill(typed)
    editor.evaluate("e=>e.setSelectionRange(e.value.indexOf('at 7s'), e.value.indexOf('at 7s'))")
    click('blendMode')
    expect(find('#blTime')).to_have_value('7')
    expect(pins.nth(1)).to_have_attribute('title','Key at 7 seconds · drag to retime or use arrow keys')
    find('[data-bl-rule="drop"]').click()
    expect(find('#blAttack')).to_have_value('1.25')
    number('blRelease', 7.5)
    click('blSource')
    typed = typed.replace('release: 25beat','release: 7.5beat')
    assert editor.input_value() == typed
    snap('Source')
    editor.fill(typed.replace('at 7s','at 0s'))
    click('blendMode')
    expect(find('#blendFault')).to_be_visible()
    expect(find('#projectSave')).to_be_disabled()
    click('moduleApply')
    expect(editor).to_be_visible()
    assert ev('mleko.engine.current===originalPlan')
    editor.fill(typed)
    click('blendMode')
    checks['invalidDraftIsolated'] = True
    # Drag across a neighbour. Confirm source order, undo and redo.
    box = pins.nth(1).bounding_box()
    graph = find('#blPlot').bounding_box()
    p.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2)
    p.mouse.down()
    p.mouse.move(graph['x']+graph['width']*.60,box['y']+12,steps=6)
    p.mouse.up()
    assert 17 < float(find('#blTime').input_value()) < 17.4
    click('blendUndo')
    expect(find('#blTime')).to_have_value('7')
    click('blendRedo')
    find('#blCurve').select_option('hold')
    number('blTime',17)
    assert find('#blSelect').input_value() == '2'
    number('blTime',13)
    expect(find('#blTime')).to_have_value('17')
    expect(find('#blNote')).to_contain_text('already exists')
    find('#blAmount').press('Home')
    expect(find('#blAmount')).to_have_value('0')
    p.keyboard.press('Control+z')
    expect(find('#blAmount')).to_have_value('85')
    find('#blSeek').dblclick(position={'x':int(graph['width']*.31),'y':55})
    expect(pins).to_have_count(6)
    click('blRemove')
    expect(pins).to_have_count(5)
    click('blendIn')
    expect(find('#blPan')).to_be_visible()
    click('blendOut')
    expect(pins).to_have_count(5)
    find('[data-bl-rule="breakdown"]').click()
    expect(find('#blHint')).to_contain_text('No breakdown')
    number('blAttack',3.5)
    click('blSource')
    result = editor.input_value()
    assert 'at 17s' in result and result.index('at 13s') < result.index('at 17s')
    assert 'curve: hold' in result and 'attack: 3.5beat' in result
    assert result[result.index('  envelope('):] == original[original.index('  envelope('):]
    blob = export(result)
    click('blendMode')
    click('moduleApply')
    wait(loaded)
    assert ev('mleko.source') == result
    click('moduleUndo')
    wait(loaded)
    assert ev('mleko.source') == original
    click('moduleClose')
    p.set_input_files('#file',dict(name='Revised.zip',mimeType='application/zip',buffer=blob))
    wait('text=>mleko.source===text && !!mleko.modulation',arg=result)
    click('blendOpen')
    expect(pins).to_have_count(5)
    checks.update(dragAcrossKey=True, keyUndoRedo=True, applicationUndo=True,
                  sourceRoundTrip=True, zipRoundTrip=True, auditionAndRestore=True)
    # Live transport, manual override and mixed code/canvas editing.
    click('blendPlay')
    wait("document.getElementById('stage').contentWindow.instrument.playing")
    before = ev('mleko.genre.position')
    wait('t=>Math.abs(mleko.genre.position-t)>.15',arg=before)
    click('blendPlay')
    wait("!document.getElementById('stage').contentWindow.instrument.playing")
    find('[data-genre=other]').click()
    wait('mleko.modulation.weights.other===1')
    expect(find('#blWarning')).to_contain_text('locked')
    find('[data-genre=auto]').click()
    click('patchMode')
    expect(find('#patchWorkspace')).to_be_visible()
    expect(find('#patchBlocked')).to_be_hidden()
    click('sceneMode')
    expect(find('#sceneWorkspace')).to_be_visible()
    click('blendMode')
    expect(pins).to_have_count(5)
    checks.update(playing=True, manualLock=True, interoperableViews=True)
    p.set_viewport_size(dict(width=390,height=844))
    find('[data-bl-rule="drop"]').click()
    snap('Mobile')
    click('blendAudition')
    expect(find('#stage')).to_be_visible()
    expect(find('#blChart')).to_be_hidden()
    p.wait_for_function("document.getElementById('stage').clientHeight >= 645")
    snap('MobileStage')
    click('blendAudition')
    expect(find('#blChart')).to_be_visible()
    for width in [320,360,390,480,640,800,1024,1200,1360,1536]:
        p.set_viewport_size(dict(width=width,height=820))
        widths = ev("""['blendWorkspace','genreBar','modules'].map(id=>{
          const el=document.getElementById(id);return el.scrollWidth-el.clientWidth})""")
        assert max(widths)<=1,(width,widths)
    checks['responsiveWidths'] = 10
    click('moduleClose')
    find('[data-score=Prism]').click()
    wait('mleko.engine.current.title==="Prism" && !!mleko.modulation')
    click('blendOpen')
    expect(find('#blEmpty')).to_be_visible()
    click('blendAdd')
    expect(pins).to_have_count(1)
    for rule in ['buildup','drop','breakdown']:
        find('[data-bl-rule='+rule+']').click()
    click('blSource')
    assert editor.input_value().count(' mix(')==4
    click('blendMode')
    for _ in range(4):
        click('blRemove')
    expect(find('#blEmpty')).to_be_visible()
    click('patchCode')
    assert editor.input_value()==(root/'Prism.mleko').read_text()
    checks['emptyToScoreAndBack']=True
    assert not errors, errors
    assert not requests, requests
    print(json.dumps(dict(**checks, browserErrors=errors, network=requests),indent=2))
