"""Offline WebGL integration, testing recurring phrases and the WebGL mix."""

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
original = (root / 'Refrain.mleko').read_text()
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
    page.set_default_timeout(60000)
    expect.set_options(timeout=45000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:300]) if m.type == 'error' else None)
    page.on('request', lambda r: requests.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    page.set_content((root / 'dist/Refrain.html').read_text())
    ev, wait, find = page.evaluate, page.wait_for_function, page.locator
    live = '() => window.mleko?.points?.length === 9 && !!mleko.modulation'
    wait(live, timeout=110000)
    expect(find("#rfOriginal")).to_be_visible(timeout=100000)

    def el(name):
        return find('#' + name)

    def click(name):
        el(name).click()

    def snap(name):
        page.mouse.move(2, 2)
        page.wait_for_timeout(350)
        page.screenshot(path=proof / ('Refrain' + name + '.png'))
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
            (proof / ('Refrain' + name + '.png')).write_bytes(blob)
        return Image.open(BytesIO(blob)).convert('RGB')

    def onset(key):
        el('moKey').select_option(str(key))
        find('[aria-label="Seek to key onset"]').click()
        return pose()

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
            assert sorted(archive.namelist()) == sorted(['Refrain.mleko', *imports])
            assert archive.read('Refrain.mleko').decode() == text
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
    assert [(p['from'],p['at']) for p in pairs]==[(0,16),(32,48)]
    assert ev('!mleko.engine.recallAt(0)')
    snap('Studio')
    archive=export(original)
    (root/'dist/Refrain.zip').write_bytes(archive)
    for i, match in enumerate(pairs):
        el('rfMatch').select_option(str(i))
        click('rfOriginal')
        former=pose()
        a=pixels('Original'+str(i))
        click('rfReturn')
        now=pose()
        b=pixels('Return'+str(i))
        print('Matched',match['from'],match['at'],diff(a,b))
        result['compare'+str(i)] = diff(a,b)
        assert now['recall']['weight']==1
        assert diff(a,b)['meanAbsoluteRGB'] < 0.01
    el('rfMatch').select_option('0')
    click('rfReturn')
    recalled=pixels()
    number('rfMix',0)
    live_frame=pixels('Unchanged')
    result['recallVsOff']=diff(recalled,live_frame)
    print(result['recallVsOff'])
    assert result['recallVsOff']['meanAbsoluteRGB']>0.1
    number('rfMix',0.5)
    half=pixels('Half')
    result['halfVsOff']=diff(live_frame,half)
    result['halfVsFull']=diff(half,recalled)
    print(result['halfVsOff'],result['halfVsFull'])
    assert min(result[k]['meanAbsoluteRGB'] for k in ('halfVsOff','halfVsFull'))>0.1
    snap('HalfMix')
    click('rfSource')
    edited=original.replace('visuals(mix: 1','visuals(mix: 0.5')
    assert editor.input_value()==edited
    snap('Source')
    revised=edited.replace('gain: 0.8','gain: 0.55')
    source(revised,'refrain(song')
    expect(el('rfGain')).to_have_value('0.55')
    number('rfThreshold',0.99)
    expect(el('rfMatch')).to_have_count(0)
    expect(find('.rfEmpty')).to_be_visible()
    assert ev('mleko.engine.refrains().length')==len(pairs)
    click('sceneBack')
    expect(el('rfMatch')).to_be_visible()
    el('rfGestures').select_option('off')
    expect(el('rfGain')).to_be_disabled()
    click('sceneBack')
    expect(el('rfGain')).to_be_enabled()
    click('rfDisable')
    expect(el('rfOpen')).to_have_count(0)
    click('sceneBack')
    expect(el('rfOpen')).to_be_visible()
    click('rfOpen')
    export(revised)
    click('moduleApply')
    wait('text=>mleko.source===text',arg=revised)
    wait(live)
    assert ev('mleko.engine.current.refrain.mix===0.5')
    click('moduleClose')
    stage=page.frame_locator('#stage').locator
    center=(pairs[0]['start']+pairs[0]['end'])/2
    stage_seek="t=>document.getElementById('stage').contentWindow.instrument.seekSeconds(t)"
    ev(stage_seek,center)
    expect(stage('#formation')).to_contain_text('Recall 1 · 50%')
    el('file').set_input_files(dict(name='Refrain.zip',mimeType='application/zip',buffer=archive))
    wait('text=>mleko.source===text && !!mleko.modulation',arg=original)
    assert ev('mleko.engine.current.refrain.mix===1')
    ev(stage_seek,center)
    expect(stage('#formation')).to_contain_text('Recall 1 · 100%')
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
    (proof/'refrain.json').write_text(report+'\n')
    print(report)
