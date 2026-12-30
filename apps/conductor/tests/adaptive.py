"""Visual round trips, variable recording clock, and local ZIP reopening."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile
from playwright.sync_api import sync_playwright, expect
import shutil
import json
import subprocess
import sys
import tempfile

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
evidence.mkdir(exist_ok=True)
original=(root/'Relay.mleko').read_text()
result,errors,network={},[],[]

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1440,height=960),
                       reduced_motion='no-preference',accept_downloads=True)
    p.set_default_timeout(60000)
    expect.set_options(timeout=12000)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text[:250]) if m.type=='error' else None)
    p.on('request', lambda r: network.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    p.set_content((root/'dist/Relay.html').read_text())
    ev,wait,find=p.evaluate,p.wait_for_function,p.locator
    live='() => window.mleko?.points?.length === 9 && !!mleko.modulation'
    wait(live)
    el=lambda n:find('#'+n)
    click=lambda n:el(n).click()
    pin=lambda n:find('#blPins [data-index="'+str(n)+'"]')
    editor=el('moduleEditor')
    timeline=lambda:ev("JSON.parse(JSON.stringify(mleko.engine.styleTimeline()))")

    def snap(name):
        p.mouse.move(2,2)
        p.wait_for_timeout(350)
        p.screenshot(path=evidence/('Relay'+name+'.png'))
        print(name,file=sys.stderr,flush=True)

    def number(n,value):
        el(n).fill(str(value))
        el(n).press('Tab')

    def check_time(t):
        wait('t=>!!mleko.modulation && Math.abs(mleko.genre.position-t)<0.00001',arg=t)
        return ev('mleko.modulation.weights')

    def export(text):
        with p.expect_download() as downloaded:
            click('projectSave')
        blob=Path(downloaded.value.path()).read_bytes()
        with ZipFile(BytesIO(blob)) as archive:
            assert archive.testzip() is None
            assert sorted(archive.namelist())==['Ice.mleko','Relay.mleko','Spectrum.mleko','Taffeta.mleko']
            for name in archive.namelist():
                assert archive.read(name)==(text.encode() if name=='Relay.mleko' else (root/name).read_bytes())
        return blob

    ev('window.startPlan=mleko.engine.current; void 0')
    first=timeline()
    result['initial']=first
    points=first['entries']
    assert len(points)==11 and points[8]['status']=='missing'
    assert 130<first['bpm']<138 and 0<=first['origin']<1
    assert abs(points[5]['time']-points[4]['time']-240/first['bpm'])<1e-8
    expect(el('blendWorkspace')).to_be_visible()
    expect(el('adUnit')).to_have_value('phrase')
    expect(find('#blPins button')).to_have_count(8)
    result['phrase']=check_time(points[3]['time'])
    assert result['phrase']['trance']>.8
    stage=p.frame_locator('#stage').locator
    expect(stage('#bar')).to_have_text('BAR 005')
    expect(stage('.meter i')).to_have_count(4)
    expect(stage('.meter i:first-child')).to_have_class('lit')
    snap('Phrase')
    (root/'dist/Relay.zip').write_bytes(export(original))
    pin(4).click()
    result['lead']=check_time(points[4]['time'])
    expect(el('adPick')).to_have_value('first')
    expect(el('adOffset')).to_have_value('-4')
    snap('Lead')
    pin(5).click()
    result['drop']=check_time(points[5]['time'])
    assert result['drop']['metal']==.8
    snap('Drop')
    click('adDormant')
    expect(el('adUnit')).to_have_value('breakdown')
    expect(el('adPick')).to_have_value('last')
    expect(el('adPosition')).to_contain_text('missing')
    el('adPick').select_option('number')
    number('adOccurrence',3)
    click('blSource')
    assert editor.evaluate('e=>e.value.slice(e.selectionStart,e.selectionEnd)').startswith('at breakdown(3) mix(')
    click('blendMode')
    click('blendUndo')
    click('blendUndo')
    expect(el('adPick')).to_have_value('last')

    # Horizontal drag keeps a section anchor relative to the impact.
    box,graph=pin(4).bounding_box(),el('blPlot').bounding_box()
    p.mouse.move(box['x']+box['width']/2,box['y']+12)
    p.mouse.down()
    p.mouse.move(box['x']+box['width']/2-2*graph['width']*60/first['bpm']/28.66,
                 box['y']+12,steps=6)
    p.mouse.up()
    expect(el('adOffset')).to_have_value('-6')
    click('blSource')
    assert editor.input_value()==original.replace('by 4beat','by 6beat')
    click('blendMode')
    click('blendUndo')
    expect(el('adOffset')).to_have_value('-4')
    click('blendRedo')
    expect(el('adOffset')).to_have_value('-6')
    number('adOffset',2.5)
    click('blSource')
    moved=original.replace('before drop(1) by 4beat','after drop(1) by 2.5beat')
    assert editor.input_value()==moved
    # Code -> chart, including the caret, the grid and the resolved label.
    typed=original.replace('by 4beat','by 8beat').replace('origin: auto','origin: 0s, tempo: 120bpm')
    editor.fill(typed)
    editor.evaluate("e=>e.setSelectionRange(e.value.indexOf('by 8beat'),e.value.indexOf('by 8beat'))")
    snap('Source')
    click('blendMode')
    expect(el('adOffset')).to_have_value('-8')
    expect(el('adPosition')).to_contain_text('0:10.320')
    assert ev('mleko.engine.current===startPlan')
    click('adGrid')
    expect(el('adBpm')).to_have_value('120')
    expect(el('adOrigin')).to_have_value('0')
    number('adBeats',3)
    number('adBars',6)
    pin(3).click()
    expect(el('adPosition')).to_contain_text('0:09.000')
    check_time(9)
    click('blendAudition')
    wait('mleko.modulation.weights.trance>.9')
    assert ev('mleko.engine.current===startPlan')
    expect(stage('#bar')).to_have_text('BAR 007')
    expect(stage('.meter i')).to_have_count(3)
    snap('Meter')
    click('blendAudition')
    expect(stage('#bar')).to_have_text('BAR 005')
    expect(stage('.meter i')).to_have_count(4)
    result['stageFollowsGrid']=True
    click('adHere')
    expect(el('adOrigin')).to_have_value('9')
    expect(el('adPosition')).to_contain_text('0:18.000')
    click('blendUndo')
    expect(el('adOrigin')).to_have_value('0')
    number('adBars',0)
    expect(el('adBars')).to_have_value('6')
    expect(el('blNote')).not_to_be_empty()
    click('adGrid')
    click('blSource')
    typed=typed.replace('beats: 4, bars: 4','beats: 3, bars: 6')
    assert editor.input_value()==typed
    editor.fill(typed.replace('drop(1)','drop(0)'))
    click('blendMode')
    expect(el('blendFault')).to_be_visible()
    expect(el('projectSave')).to_be_disabled()
    assert ev('mleko.engine.current===startPlan')
    click('blendRepair')
    editor.fill(typed)
    click('blendMode')
    pin(3).click()
    el('adUnit').select_option('bar')
    expect(el('blTime')).to_have_value('6')
    el('adUnit').select_option('beat')
    expect(el('blTime')).to_have_value('18')
    el('adUnit').select_option('s')
    expect(el('blTime')).to_have_value('9')
    el('adUnit').select_option('drop')
    expect(el('adPosition')).to_contain_text('Overridden')
    el('adPick').select_option('last')
    number('adOffset',-2)
    click('blSource')
    revised=typed.replace('at 1phrase','before drop(last) by 2beat')
    assert editor.input_value()==revised
    archive=export(revised)
    click('blendMode')
    click('moduleApply')
    wait(live)
    assert ev('mleko.source')==revised
    click('moduleUndo')
    wait(live)
    assert ev('mleko.source')==original
    click('moduleClose')
    el('file').set_input_files(dict(name='Revised.zip',mimeType='application/zip',buffer=archive))
    wait('text=>mleko.source===text && !!mleko.modulation',arg=revised)
    reloaded=timeline()
    assert reloaded['beats']==3 and reloaded['bars']==6 and reloaded['bpm']==120
    assert abs(reloaded['entries'][3]['time']-13.32)<1e-5
    result.update(dragKeepsAnchor=True,gridRoundTrip=True,invalidDraftIsolated=True,
                  sourceToSelection=True,previewAndApplyUndo=True,zipRoundTrip=True)
    find('[data-score=Relay]').click()
    wait('text=>mleko.source===text && !!mleko.modulation',arg=original)
    click('blendOpen')
    el('adSnap').select_option('bar')
    el('blSeek').evaluate("e=>{e.value=9.3;e.dispatchEvent(new Event('input'))}")
    check_time(9.3)
    p.wait_for_timeout(150)
    click('blendAdd')
    expect(el('adUnit')).to_have_value('bar')
    expect(el('blTime')).to_have_value('5')
    click('blRemove')
    assert ev('mleko.source')==original
    result['snap']=True
    pin(4).click()
    click('adGrid')
    for w in [320,360,390,480,640,800,860,920,1024,1200,1360,1536]:
        p.set_viewport_size(dict(width=w,height=844))
        widths=ev("""['blendWorkspace','genreBar','modules'].map(id=>{
          const el=document.getElementById(id);return el.scrollWidth-el.clientWidth})""")
        assert max(widths)<=1,(w,widths)
        assert ev("[...document.querySelectorAll('nav button')].every(b=>b.getBoundingClientRect().right<=innerWidth+.1)"),w
        if w==390:snap('Phone')
    result['responsiveWidths']=12
    click('adGrid')
    p.set_viewport_size(dict(width=1440,height=960))
    # Cut the intro from the bundled excerpt, stream-copying original MP3
    # frames to a temporary file. No external recording or tag is required.
    if shutil.which('ffmpeg'):
        with tempfile.TemporaryDirectory() as work:
            clip=Path(work)/'Shorter intro.mp3'
            subprocess.run(['ffmpeg','-loglevel','error','-ss','3.58','-i',str(root/'assets/loop.mp3'),
                            '-map_metadata','-1','-c:a','copy',str(clip)],check=True)
            stage('#audioFile').set_input_files(str(clip))
            expect(stage('#track')).to_have_text('Shorter intro')
            if stage('#play').get_attribute('aria-pressed')=='true':stage('#play').click()
            wait(live)
            wait('mleko.genre.styles.at(-1)?.time<26')
            new=timeline()
            assert new['entries'][5]['status']=='key',new
            assert abs(new['bpm']-first['bpm']) < 1,new
            assert abs(new['entries'][5]['time']-points[5]['time']+3.58)<.15,new
            assert ev('mleko.source')==original and not ev('mleko.genre.tagsEnabled')
            assert abs(ev('()=>{const t=mleko.engine.styleTimeline();return t.beatAt(t.entries[5].time)-t.beatAt(t.entries[4].time)}')-4)<1e-8
            result['shorterIntro']=new
            pin(4).click()
            check_time(new['entries'][4]['time'])
            expect(stage('#bar')).to_have_text('BAR 005')
            snap('Shifted')
    assert not errors,errors
    assert not network,network
    print(json.dumps(dict(**result,browserErrors=errors,network=network),indent=2))
