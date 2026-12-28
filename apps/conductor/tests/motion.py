"""Orbit UI integration. Use only bundled material and an offline, muted browser."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile
from playwright.sync_api import sync_playwright,expect
import json,shutil,subprocess,tempfile,sys
root=Path(__file__).resolve().parents[1]
proof=root/'evidence'
proof.mkdir(exist_ok=True)
original=(root/'Orbit.mleko').read_text()
errors,requests,result=[],[],{}
with sync_playwright() as pw,pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1440,height=960),
                       reduced_motion='no-preference',accept_downloads=True)
    p.set_default_timeout(60000)
    expect.set_options(timeout=18000)
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text[:250]) if m.type=='error' else None)
    p.on('request',lambda r:requests.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    p.set_content((root/'dist/Orbit.html').read_text())
    ev,wait,find=p.evaluate,p.wait_for_function,p.locator
    live='() => window.mleko?.points?.length === 9 && !!mleko.modulation'
    wait(live)
    el=lambda n:find('#'+n)
    click=lambda n:el(n).click()
    key=lambda i:find('[data-motion="'+str(i)+'"]')
    pick=lambda i:el('moKey').select_option(str(i))
    stage=p.frame_locator('#stage').locator
    editor=el('moduleEditor')
    timeline=lambda:ev("JSON.parse(JSON.stringify(mleko.engine.motionTimeline()))")
    def pose():
        expect(el('sceneGlError')).to_be_hidden()
        expect(el('sceneBlocked')).to_be_hidden()
        return json.loads(el('scenePreview').get_attribute('data-pose'))
    def snap(name):
        p.mouse.move(2,2)
        p.wait_for_timeout(350)
        p.screenshot(path=proof/('Orbit'+name+'.png'))
        print(name,file=sys.stderr,flush=True)
    def number(n,value):
        el(n).fill(str(value))
        el(n).press('Enter')
    def export(text):
        with p.expect_download() as downloaded:
            click('projectSave')
        blob=downloaded.value.path().read_bytes()
        with ZipFile(BytesIO(blob)) as z:
            assert sorted(z.namelist())==['Ice.mleko','Orbit.mleko','Spectrum.mleko','Taffeta.mleko']
            assert z.read('Orbit.mleko').decode()==text
            for f in ('Ice.mleko','Spectrum.mleko','Taffeta.mleko'):
                assert z.read(f)==(root/f).read_bytes()
        return blob
    def drag(target,dx):
        box=target.bounding_box()
        x=box['x']+box['width']/2
        y=box['y']+box['height']/2
        p.mouse.move(x,y)
        p.mouse.down()
        p.mouse.move(x+dx,y,steps=6)
        p.mouse.up()
    def sample(i,frac):
        pick(i)
        t=first['entries'][i]['time']+first['entries'][i]['duration']*60/first['bpm']*frac
        el('sceneSeek').evaluate(" (e,t)=>{e.value=t;e.dispatchEvent(new Event('input'))}",t)
        return pose()
    ev('window.startPlan=mleko.engine.current; void 0')
    first=timeline()
    result['initial']=first
    expect(el('sceneMotion')).to_have_attribute('aria-pressed','true')
    expect(el('moKey')).to_have_value('2')
    assert len(first['entries'])==14 and first['entries'][13]['status']=='missing'
    assert first['entries'][4]['time']==ev('mleko.engine.styleTimeline().entries[5].time')
    assert pose()['from']=='bloom' and pose()['to']=='iris' and abs(pose()['phase']-.5)<.001
    result['morph']=pose()
    snap('Morph')
    (root/'dist/Orbit.zip').write_bytes(export(original))
    result['veil']=sample(9,1)
    assert abs(pose()['abstract']-.97)<.002,pose()
    snap('Veil')
    key(4).click()
    result['burst']=pose()
    assert pose()['member']=='shards' and pose()['count']==144 and .7<pose()['flight']<.75,pose()
    snap('Burst')
    result['return']=sample(5,.5)
    assert pose()['kind']=='reassemble' and abs(pose()['flight']-.5)<.001,pose()
    snap('Return')
    result['iris']=sample(5,1.1)
    assert pose()['parts']==145 and pose()['flight']==0 and pose()['to']=='iris',pose()
    snap('Iris')
    click('moInactive')
    expect(el('moUnit')).to_have_value('breakdown')
    expect(el('moPick')).to_have_value('last')
    pick(4)
    # A grid edit is shared with both studios, while Stage stays on its applied plan.
    find('[aria-label="Edit motion beat grid"]').click()
    number('moGridBeats',3)
    number('moGridBars',6)
    number('moGridTempo',120)
    expect(el('moGridTempo')).to_have_value('120')
    snap('Grid')
    click('blendMode')
    if not el('adBeats').is_visible(): click('adGrid')
    expect(el('adBeats')).to_have_value('3')
    expect(el('adBars')).to_have_value('6')
    expect(el('adBpm')).to_have_value('120')
    assert ev('mleko.engine.current===startPlan')
    click('sceneMode')
    click('moduleReset')
    click('sceneMotion')
    pick(4)
    result['sharedGrid']=True
    field=find('.moShape').bounding_box()
    two=120/first['bpm']*field['width']/ev('mleko.engine.recordingDuration')
    drag(key(4),two)
    expect(el('moOffset')).to_have_value('2')
    click('patchCode')
    assert editor.input_value()==original.replace('at drop(1) explode','after drop(1) by 2beat explode')
    click('sceneMode')
    expect(el('moKey')).to_have_value('4')
    click('sceneBack')
    expect(el('moOffset')).to_have_value('0')
    click('sceneForward')
    expect(el('moOffset')).to_have_value('2')
    click('sceneBack')
    drag(key(4).locator('.moEnd'),two)
    expect(el('moOver')).to_have_value('4')
    click('sceneBack')
    expect(el('moOver')).to_have_value('2')
    result['dragAndResize']=True
    # Retarget a key using a physical entity chip.
    find('[data-actor="bloom"]').drag_to(key(5))
    expect(el('moTarget')).to_have_value('bloom')
    click('sceneBack')
    expect(el('moTarget')).to_have_value('shards')
    number('moCount',192)
    expect(el('moCount')).to_have_value('192')
    assert pose()['count']==192 and ev('mleko.engine.current===startPlan')
    click('patchCode')
    changed=original.replace('count: 144','count: 192')
    assert editor.input_value()==changed
    assert editor.evaluate('e=>e.value.slice(e.selectionStart,e.selectionEnd)').startswith('at drop(1) explode')
    revised=changed.replace('over: 2bar, twist: -0.78','over: 1.5bar, twist: -0.51').replace('to: 0.97','to: 0.76')
    editor.fill(revised)
    editor.evaluate("e=>e.setSelectionRange(e.value.indexOf('to: 0.76'),e.value.indexOf('to: 0.76'))")
    snap('Code')
    click('sceneMode')
    expect(el('moKey')).to_have_value('9')
    expect(el('moTo')).to_have_value('0.76')
    number('moTo',0.93)
    click('sceneBack')
    pick(2)
    expect(el('moOver')).to_have_value('1.5')
    expect(el('moTwist')).to_have_value('-0.51')
    el('moUnit').select_option('bar')
    expect(el('moTime')).to_have_value('4')
    el('moUnit').select_option('beat')
    expect(el('moTime')).to_have_value('16')
    click('sceneBack')
    click('sceneBack')
    expect(el('moUnit')).to_have_value('phrase')
    click('sceneAddCue')
    find('[aria-label="Add abstract"]').click()
    expect(el('moAction')).to_have_value('abstract')
    el('moAction').select_option('explode')
    expect(el('moCount')).to_have_value('96')
    find('[aria-label="Delete motion key"]').click()
    click('patchCode')
    assert editor.input_value()==revised
    editor.fill(revised.replace('count: 192','count: 9000'))
    click('sceneMode')
    expect(el('sceneBlocked')).to_be_visible()
    expect(el('projectSave')).to_be_disabled()
    assert ev('mleko.engine.current===startPlan')
    click('sceneRepair')
    editor.fill(revised)
    click('sceneMode')
    result.update(retarget=True,codeToVisual=True,visualToCode=True,invalidDraftIsolated=True)
    arc=export(revised)
    click('moduleApply')
    wait('text=>mleko.source===text',arg=revised)
    wait(live)
    assert ev('mleko.engine.current.motion[4].count')==192
    click('moduleUndo')
    wait('text=>mleko.source===text',arg=original)
    click('moduleClose')
    el('file').set_input_files(dict(name='Orbit.zip',mimeType='application/zip',buffer=arc))
    wait('text=>mleko.source===text&&!!mleko.modulation',arg=revised)
    assert ev('mleko.engine.current.motion[2].over')==1.5
    find('[data-score=Orbit]').click()
    wait('text=>mleko.source===text&&!!mleko.modulation',arg=original)
    result['zipAndApply']=True
    # Check live stage readout, including the Milk and WebGL path.
    t=first['entries'][4]['time']+.7*60/first['bpm']
    ev("t=>document.getElementById('stage').contentWindow.instrument.seekSeconds(t)",t)
    expect(stage('#formation')).to_contain_text('144')
    expect(stage('#percent')).to_have_text(str(round(100*result['burst']['abstract']))+'%')
    snap('Stage')
    click('motionOpen')
    wait("document.getElementById('moKey').offsetWidth>0")
    pick(4)
    # Exercise audio sync with a muted browser and the original local audio.
    el('moSync').check()
    click('scenePlay')
    wait("document.getElementById('stage').contentWindow.instrument.playing")
    wait("document.getElementById('stage').contentWindow.instrument.position>14.85")
    click('scenePlay')
    wait("!document.getElementById('stage').contentWindow.instrument.playing")
    el('moSync').uncheck()
    result['audioSync']=True
    widths=[320,355,390,480,640,735,736,768,820,860,940,1024,1200,1360,1536]
    for w in widths:
        p.set_viewport_size(dict(width=w,height=844))
        borders=ev("""()=>['modules','sceneWorkspace','sceneTransport','sceneInspector','genreBar'].map(id=>{
          const el=document.getElementById(id);return el.scrollWidth-el.clientWidth})""")
        assert max(borders)<=1,(w,borders)
        assert ev("[...document.querySelectorAll('nav button')].every(b=>b.getBoundingClientRect().right<=innerWidth+.1)"),w
        if w==390:
            pick(4)
            el('sceneWorkspace').evaluate("e=>e.scrollTop=0")
            snap('Phone')
    result['widths']=widths
    p.set_viewport_size(dict(width=1440,height=960))
    if shutil.which('ffmpeg'):
        with tempfile.TemporaryDirectory() as work:
            clip=Path(work)/'Shorter intro.mp3'
            subprocess.run(['ffmpeg','-loglevel','error','-ss','3.58','-i',str(root/'assets/loop.mp3'),
                            '-map_metadata','-1','-c:a','copy',str(clip)],check=True)
            import base64
            data=p.evaluate_handle("""b=>{
                const dt=new DataTransfer();
                const bytes=Uint8Array.from(atob(b),c=>c.charCodeAt(0));
                dt.items.add(new File([bytes],'Shorter intro.mp3',{type:'audio/mpeg'}));
                return dt;
            }""",base64.b64encode(clip.read_bytes()).decode())
            el('sceneWorkspace').dispatch_event('drop',{'dataTransfer':data})
            expect(el('moAudio')).to_contain_text('Shorter intro')
            wait(live)
            new=timeline()
            assert new['entries'][4]['status']=='key',new
            assert abs(new['bpm']-first['bpm']) < 1 and abs(new['entries'][4]['time']-10.66)<.16,new
            assert ev('mleko.source')==original and not ev('mleko.genre.tagsEnabled')
            assert abs(new['entries'][4]['beat']-new['entries'][3]['beat']-4)<1e-8
            pick(4)
            assert pose()['count']==144 and abs(pose()['flight']-result['burst']['flight'])<.00001
            result['shorterIntro']=new
            snap('Shifted')
    assert not errors,errors
    assert not requests,requests
    print(json.dumps(dict(**result,browserErrors=errors,network=requests),indent=2))
