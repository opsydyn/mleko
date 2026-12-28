"""Optional interoperability test using temporary conversions of assets/loop.mp3."""
from base64 import b64encode
from pathlib import Path
import json
import shutil
import subprocess
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
cases = [
    ('wav','pcm_s16le','Progressive Trance','trance'),
    ('flac','flac','Minimal Techno','techno'),
    ('ogg','libvorbis','Metalcore','metal'),
    ('opus','libopus','Psytrance','trance'),
    ('m4a','aac','Detroit Techno','techno'),
    ('mp3','copy','Symphonic Metal','metal'),
    ('mp3','copy','Chamber Music','other'),
]
errors, result = [], []
with TemporaryDirectory() as folder, sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=940,height=750),reduced_motion='reduce')
    p.set_default_timeout(60000)
    p.on('pageerror', lambda e:errors.append(str(e)))
    p.on('console', lambda m:errors.append(m.text[:250]) if m.type=='error' else None)
    p.set_content((root/'dist/Prism.html').read_text())
    p.wait_for_function('() => window.mleko?.points?.length === 9 && !!mleko.modulation')
    anchor=p.frame_locator('#stage').locator('#audioFile')
    for idx,(container,codec,tag,family) in enumerate(cases):
        sample = Path(folder)/('Test-'+str(idx)+'.'+container)
        # Retain the supplied local recording, change only its encoding and tag.
        subprocess.run(['ffmpeg','-nostdin','-v','error','-i',str(root/'assets/loop.mp3'),
            '-map','0:a:0','-c:a',codec,'-map_metadata','-1','-metadata','genre='+tag,str(sample)],
            check=True)
        status=anchor.evaluate("""async (el,[name,encoded])=>{
          const file=new File([Uint8Array.from(atob(encoded), c=>c.charCodeAt(0))],name);
          await window.instrument.loadAudio(file,false);
          return [document.querySelector('#track').textContent,document.querySelector('#notice').textContent]
        }""",[sample.name,b64encode(sample.read_bytes()).decode()])
        assert status[0]==sample.stem, (container,status)
        p.wait_for_function('() => !mleko.genre.pending && mleko.modulation && mleko.points.length === 9')
        values=p.evaluate('''() => ({format:mleko.genre.format,tag:mleko.genre.raw,
           mode:mleko.genre.mode,active:mleko.genre.active})''')
        assert values['tag']==[tag] and values['active']==family and values['mode']=='auto', (container,values)
        p.wait_for_function('f => mleko.modulation?.genre===f',arg=family)
        result.append(dict(container=container,**values))
    assert not errors,errors
    print(json.dumps(result,indent=2))
