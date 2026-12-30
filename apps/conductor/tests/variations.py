"""Offline WebGL integration, testing three returns and typed visual edits."""

from base64 import b64decode
from io import BytesIO
import json
from pathlib import Path
import shutil
import sys
from zipfile import ZipFile

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[1]
proof = root / 'evidence'
proof.mkdir(exist_ok=True)
original = (root / 'Variations.mleko').read_text()
result, errors, requests = {}, [], []


def diff(a, b):
    """Compare rendered pixels, independent of captions, selection or pointer position."""
    assert a.size == b.size
    delta = ImageChops.difference(a, b)
    return dict(meanAbsoluteRGB=sum(ImageStat.Stat(delta).mean) / 3,
                maximum=max(hi for lo, hi in delta.getextrema()))


with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
) as browser:
    desktop = dict(width=1480, height=1040)
    page = browser.new_page(offline=True, viewport=desktop, reduced_motion='no-preference',
                            accept_downloads=True)
    page.set_default_timeout(125000)
    expect.set_options(timeout=75000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:300]) if m.type == 'error' else None)
    page.on('request', lambda r: requests.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    page.set_content((root / 'dist/Variations.html').read_text())
    ev, wait, find = page.evaluate, page.wait_for_function, page.locator
    live = '() => window.mleko?.points?.length === 9 && !!mleko.modulation'
    wait(live, timeout=135000)
    expect(find("#rfOriginal")).to_be_visible(timeout=100000)

    def el(name):
        return find('#' + name)

    def click(name):
        el(name).click()

    def snap(name):
        page.mouse.move(2, 2)
        page.wait_for_timeout(350)
        page.screenshot(path=proof / ('Variations' + name + '.png'))
        print(name, file=sys.stderr, flush=True)

    def pose():
        expect(el('sceneGlError')).to_be_hidden()
        expect(el('sceneBlocked')).to_be_hidden()
        data = json.loads(el('scenePreview').get_attribute('data-pose'))
        for voice in data['voices']:
            if voice.get('weights'):
                assert min(voice['weights']) >= 0 and abs(sum(voice['weights'])-1)<1e-10
        weights = data['weights']
        assert min(weights.values()) >= 0 and abs(sum(weights.values()) - 1) < 1e-10, data
        return data

    def pixels(name=None):
        data = el('scenePreview').evaluate("""canvas=>{
            const gl=canvas.getContext('webgl2');
            if(gl.isContextLost() || gl.getError()) throw Error('WebGL draw failed');
            return canvas.toDataURL('image/png').split(',')[1];
        }""")
        blob = b64decode(data)
        if name:
            (proof / ('Variations' + name + '.png')).write_bytes(blob)
        return Image.open(BytesIO(blob)).convert('RGB')


    def seek(seconds):
        el('sceneSeek').evaluate("""(e,t)=>{
            e.value=t;
            e.dispatchEvent(new Event('input'));
        }""", seconds)
        return pose()

    def export(text):
        with page.expect_download() as downloaded:
            click('projectSave')
        blob = downloaded.value.path().read_bytes()
        with ZipFile(BytesIO(blob)) as archive:
            imports = ['Ice.mleko', 'Spectrum.mleko', 'Taffeta.mleko']
            assert sorted(archive.namelist()) == sorted(['Variations.mleko', *imports])
            assert archive.read('Variations.mleko').decode() == text
            for path in imports:
                assert archive.read(path) == (root / path).read_bytes()
        return blob

    editor = el('moduleEditor')

    def number(id, value):
        el(id).fill(str(value))
        el(id).press('Enter')
        expect(el(id)).to_have_value(str(value))

    def source(text, marker):
        if not editor.is_visible(): click('patchCode')
        editor.fill(text)
        editor.evaluate('(e,s)=>{let i=e.value.indexOf(s);e.setSelectionRange(i,i)}', marker)
        click('sceneMode')
        expect(el('sceneBlocked')).to_be_hidden()

    pairs=result['matches']=ev('mleko.engine.refrains()')
    assert [(p['from'],p['at']) for p in pairs]==[(0,16),(32,40),(32,48),(32,56)]
    assert [p['evolution']['inputs']['visits'] for p in pairs]==[1,1,2,3]
    archive=export(original)
    (root/'dist/Variations.zip').write_bytes(archive)
    expect(el('rfEvolve')).to_have_attribute('aria-pressed','true')
    assert all(('2 · Visit '+str(i)) in el('rfMatch').locator('option').nth(i).inner_text()
               for i in [1,2,3])
    snap('Studio')
    el('rfMatch').select_option('1')
    click('rfOriginal')
    assert not pose().get('recall')
    frames=[pixels('Original')]
    snap('Start')
    result['frames']=[]
    for i, match in enumerate(pairs[1:],1):
        el('rfMatch').select_option(str(i))
        click('rfReturn')
        now=pose()
        assert now['recall']['weight']==1
        assert now['recall']['evolution']==match['evolution']
        expect(find('.evHeader')).to_contain_text('Visit '+str(i))
        for key,value in match['evolution']['outputs'].items():
            assert abs(float(el('ev'+key.capitalize()).get_attribute('data-value'))-value)<1e-8
        b=pixels('Visit'+str(i))
        diffs=[diff(frame,b) for frame in frames]
        assert min(d['meanAbsoluteRGB'] for d in diffs)>0.3, diffs
        frames.append(b)
        result['frames'].append(dict(visit=i,abstract=now['abstract'],differences=diffs))
        snap('Studio'+str(i))
    click('rfOriginal')
    assert diff(frames[0],pixels())['maximum']==0
    click('rfReturn')
    assert diff(frames[3],pixels())['maximum']==0
    result['seekExact']=True
    click('evShift')
    expect(el('evCoeff-visits')).to_have_value('1')
    number('evCoeff-visits',2)
    assert el('evShift').get_attribute('data-value')=='6'
    assert diff(frames[3],pixels())['maximum']==0
    click('rfSource')
    edited=original.replace('visits * 1pad','visits * 2pad')
    assert editor.input_value()==edited
    assert 'visits * 2pad' in editor.evaluate('e=>e.value.slice(e.selectionStart,e.selectionEnd)')
    editor.evaluate('e=>e.scrollTop-=180')
    snap('Source')
    revised=edited.replace('visits * 0.21turn','visits * 0.31turn')
    source(revised,'hue <-')
    expect(el('evHue')).to_have_attribute('aria-pressed','true')
    expect(el('evCoeff-visits')).to_have_value('0.31')
    el('rfMatch').select_option('3')
    assert diff(frames[3],pixels())['meanAbsoluteRGB']>0.1
    assert ev('mleko.engine.refrains()[3].evolution.outputs.shift')==3
    click('rfDisableEvolve')
    expect(el('rfEnableEvolve')).to_be_visible()
    el('rfMatch').select_option('3')
    click('rfReturn')
    assert not pose()['recall'].get('evolution')
    result['plainRefrain']=diff(frames[0],pixels())
    assert result['plainRefrain']['maximum']==0
    click('sceneBack')
    expect(el('rfEvolve')).to_be_visible()
    click('rfEvolve')
    export(revised)
    click('moduleApply')
    wait('text=>mleko.source===text',arg=revised)
    wait(live)
    assert ev('mleko.engine.refrains()[3].evolution.outputs.shift')==6
    click('moduleClose')
    el('file').set_input_files(dict(name='Variations.zip',mimeType='application/zip',buffer=archive))
    wait('text=>mleko.source===text && !!mleko.modulation',arg=original)
    assert ev('mleko.engine.refrains()[3].evolution.outputs.shift')==3
    stage=page.frame_locator('#stage').locator
    center=(pairs[3]['start']+pairs[3]['end'])/2
    stage_seek="t=>document.getElementById('stage').contentWindow.instrument.seekSeconds(t)"
    ev(stage_seek,center)
    expect(stage('#formation')).to_contain_text('Visit 3')
    result['stage']=stage('#formation').text_content()
    result.update(codeToVisual=True,visualToCode=True,apply=True,archiveRoundtrip=True)
    snap('Stage')
    click('motionOpen')
    expect(el('rfOpen')).to_be_visible()
    click('rfOpen')
    # Drop a silent control, followed by a fresh copy of the demo audio.
    import wave
    empty=BytesIO()
    with wave.open(empty,'wb') as wav:
        wav.setparams((1,2,16000,0,'NONE','not compressed'))
        wav.writeframes(bytes(16000*2*16))
    def drop(name,mime,data):
        handle=page.evaluate_handle("""()=> {
            let input=document.createElement('input');
            input.type='file'; return input;
        }""")
        handle.as_element().set_input_files(dict(name=name,mimeType=mime,buffer=data))
        assert handle.evaluate("""input=>{
            const dt=new DataTransfer();
            dt.items.add(input.files[0]);
            const event = new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true});
            return !document.getElementById('sceneWorkspace').dispatchEvent(event);
        }""")
        handle.dispose()
        expect(stage('#track')).to_have_text(name.split('.')[0])
    drop('Quiet.wav','audio/wav',empty.getvalue())
    expect(find('.rfEmpty')).to_be_visible()
    assert ev('mleko.engine.refrains().length')==0
    snap('Silence')
    if shutil.which('ffmpeg'):
        import subprocess
        flac = subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(root/'assets/loop.mp3'),
            '-t','13','-ar','44100','-f','flac','pipe:1'])
        drop('Short.flac','audio/flac',flac)
        wait('()=>!!mleko.modulation')
        result['shortFlac'] = ev('mleko.engine.refrains()')
        assert abs(ev('mleko.engine.recordingDuration')-13)<0.05
        assert all(m['end']<=13.05 for m in result['shortFlac'])
    drop('Return.mp3','audio/mpeg',(root / 'assets/loop.mp3').read_bytes())
    expect(el('rfMatch')).to_be_visible()
    result['freshDrop']=ev('mleko.engine.refrains()')
    assert result['freshDrop']==pairs
    assert [m['evolution']['inputs']['visits'] for m in result.get('shortFlac', [])] in ([],[1])
    wait('()=>!!mleko.modulation')
    click('rfReturn')
    assert pose()['recall']['weight']==1
    result.update(silentControl=True,dropAudio=True)
    result['widths']=[320,390,735,768,940,1024,1200,1440]
    for width in result['widths']:
        print('Checking', width)
        page.set_viewport_size(dict(width=width,height=844))
        borders=ev("""()=>['modules','sceneWorkspace','sceneTransport','sceneInspector','genreBar'].map(id=>{
            const el=document.getElementById(id);
            return el.scrollWidth-el.clientWidth;
        })""")
        assert max(borders)<=1, (width,borders)
        if width==390:
            el('sceneWorkspace').evaluate("e=>e.scrollTop=0")
            snap('Phone')
    assert not errors,errors
    assert not requests,requests
    result.update(browser=browser.version,backend='WebGL2 via SwiftShader',browserErrors=errors,network=requests)
    report=json.dumps(result,indent=2)
    (proof/'variations.json').write_text(report+'\n')
    print(report)
