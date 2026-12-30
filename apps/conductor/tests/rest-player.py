"""Offline test of the packed Rest instrument, including the real Web Audio schedule."""
from base64 import b64encode
from io import BytesIO
import json
from pathlib import Path
import shutil
import wave
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
proof = root / 'evidence'
proof.mkdir(exist_ok=True)
errors, requests, sizes = [], [], []
recording = (root / 'assets/loop.mp3').read_bytes()
example = (root / 'Rest.mleko').read_text()
quiet = BytesIO()
with wave.open(quiet, 'wb') as wav:
    wav.setparams((1, 2, 16000, 0, 'NONE', 'none'))
    wav.writeframes(bytes(12 * 16000 * 2))

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True, viewport=dict(width=1400, height=888))
    page.set_default_timeout(8000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url[:80]) if not r.url.startswith('blob:') else None)
    page.set_content((root / 'dist/Rest.html').read_text())
    js = page.evaluate
    wait = page.wait_for_function
    click = page.click
    wait('()=>window.mleko && !mleko.busy && mleko.gaps.length && field.dataset.pose')
    assert js('mleko.source') == example
    assert not js('mleko.player.playing')
    baseline = js('mleko.gaps')
    assert len(baseline) >= 4
    assert js('document.querySelectorAll("#imprints button").length') == 3
    js("""() => {
        window.starts=[]; window.poses=[];
        const start=AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start=function(at,offset,length) {
          starts.push({at,offset,length});
          return start.call(this,at,offset,length);
        };
        new MutationObserver(()=>poses.push(JSON.parse(field.dataset.pose)))
          .observe(field,{attributes:true,attributeFilter:['data-pose']});
    }""")

    def shot(filename):
        page.mouse.move(1,1)
        page.wait_for_timeout(230)
        page.screenshot(path=str(proof / (filename+'.png')), full_page=True)

    def drop(name, data, kind):
        js("""([name,encoded,kind])=>{
          const dt = new DataTransfer();
          dt.items.add(new File([Uint8Array.from(atob(encoded),s=>s.charCodeAt(0))], name,{type:kind}));
          for(const event of ['dragenter','dragover','drop'])
            document.dispatchEvent(new DragEvent(event,{bubbles:true,cancelable:true,dataTransfer:dt}));
        }""",[name, b64encode(data).decode(), kind])

    shot('Rest')
    for w,h in [(320,670),(390,844),(690,740),(691,740),(800,600),(1024,635),(1440,900)]:
        page.set_viewport_size(dict(width=w,height=h))
        wait('()=>field.width===field.clientWidth')
        sizing = js("""()=> {
          const visible = id => {
            const r=document.getElementById(id).getBoundingClientRect();
            return r.top>=0 && r.left>=0 && r.right<=innerWidth+0.5 && r.bottom<=innerHeight+0.5;
          };
          return {width:innerWidth,height:innerHeight,scroll:document.body.scrollWidth,
            out:['heart','prev','next','open','arm','cue','imprints','play','volume'].filter(id=>!visible(id))};
        }""")
        sizes.append(sizing)
        assert not sizing['out'] and sizing['scroll']<=w, sizing
        if w==390:
            shot('RestPhone')
        if w in (320,691,1440):
            click('#edit')
            assert js('studio.scrollWidth<=studio.clientWidth+1'), w
            if w==1440:
                shot('RestScore')
            click('#close')

    click('#next')
    assert js('mleko.selected.index===1')
    click('#prev')
    wait('()=>JSON.parse(field.dataset.pose).gap>0.89')
    assert not js('starts.length')
    shot('RestGap')
    click('#heart')
    wait('()=>poses.some(p=>p.hit && p.ripple>0)')
    assert js('starts.length===1 && !mleko.player.playing')
    gap = js('mleko.selected')
    assert abs(js('starts[0].offset') - gap['sourceTime']) < 1e-8
    page.locator('#imprints button:not(.selected):enabled').first.click()
    wait('()=>starts.length===2')
    chosen = js('mleko.selected')
    assert chosen['sourceTime'] != gap['sourceTime']
    assert abs(js('starts[1].offset') - chosen['sourceTime']) < 1e-8
    assert chosen['sourceTime'] in gap['historyTimes']
    page.keyboard.press('a')
    assert js('mleko.player.count===1')
    js('poses.length=starts.length=0')
    click('#cue')
    wait('()=>starts.length===2')
    track, answer = js('starts')
    crossing = answer['at'] - track['at'] + track['offset']
    assert abs(crossing-chosen['time']) < 1e-8
    assert abs(chosen['sourceTime']-answer['offset']) < 1e-8
    length = js("""()=>{const grid=mleko.engine.styleTimeline(), t=mleko.selected.sourceTime;
          return grid.secondsAt(grid.beatAt(t)+0.5)-t}""")
    assert abs(length-answer['length']) < 1e-8
    wait('()=>poses.some(p=>p.hit && p.armed && p.ripple>0)')
    assert js('poses.some(p=>p.anticipation>0 && !p.hit)')
    wait('()=>!mleko.player.playing')
    assert js('mleko.selected.index===0 && !mleko.player.previewing')
    click('#clear')
    assert not js('mleko.player.count')
    js('starts.length=0')
    click('#cue')
    wait('()=>starts.length && !mleko.player.playing')
    assert js('starts.length===1 && mleko.selected.index===0')
    unfilled=js('starts[0]')
    assert unfilled['offset']==track['offset'] and unfilled['length']==track['length']
    click('#marks button[aria-label^="Gap 3 "]')
    click('#cue')
    wait('()=>mleko.player.playing')
    page.wait_for_timeout(180)
    assert js('mleko.selected.index===2')
    click('#play')
    click('#motion')
    wait('()=>JSON.parse(field.dataset.pose).beat===0')
    click('#motion')
    click('#mute')
    assert js('mleko.player.volume===0')
    click('#mute')
    assert js('mleko.player.volume>0')
    click('#arm')
    click('#edit')
    page.fill('#code',example.replace('4beat','4s',1))
    assert page.is_disabled('#apply') and page.is_disabled('#save')
    diagnostic = page.inner_text('#message')
    assert js('mleko.source')==example
    click('#back')
    assert page.input_value('#code')==example
    click('#forward')
    assert page.is_disabled('#apply')
    click('#back')
    page.fill('#param-tension','0.45')
    page.press('#param-tension','Enter')
    changed = example.replace('tension: 0.8','tension: 0.45')
    assert page.input_value('#code')==changed
    with page.expect_download() as saving:
        click('#save')
    assert Path(saving.value.path()).read_text()==changed
    click('#apply')
    assert js('mleko.source')==changed and js('mleko.player.count===1')
    drop('Revised.mleko',changed.replace('band: all','band: kick').encode(),'text/plain')
    wait("()=>studio.open && document.getElementById('param-band').value==='kick'")
    click('#apply')
    assert js('mleko.player.count===0 && mleko.gaps.every(g=>g.band==="kick")')
    page.set_input_files('#scoreFile',str(root / 'Rest.mleko'))
    wait('expected=>studio.open && code.value===expected', arg=example)
    click('#apply')
    assert js('mleko.gaps')==baseline
    click('#arm')
    drop('silence.wav',quiet.getvalue(),'audio/wav')
    wait("()=>!mleko.busy && trackName.textContent==='silence'")
    assert js('!mleko.player.count && !mleko.gaps.length && heart.disabled && answers.hidden')
    click('#play')
    wait('()=>mleko.player.time>0.1')
    click('#play')
    drop('Demo again.mp3',recording,'audio/mpeg')
    wait("()=>!mleko.busy && trackName.textContent==='Demo again'")
    assert js('mleko.gaps')==baseline
    page.set_input_files('#audioFile',dict(name='broken.mp3',mimeType='audio/mpeg',buffer=b'no audio'))
    wait("()=>!mleko.busy && notice.textContent.includes('Could not read')")
    assert js('mleko.gaps')==baseline
    # Render both complete previews in memory. OfflineAudioContext starts
    # rendering only after scheduling, so supply a running clock at t=0.
    # All audio nodes and the track, envelopes and compressor are real.
    transport=(root/'src/rest-transport.mjs').read_text().replace('export function','function',1)
    page.add_script_tag(content=transport)
    mix = js("""async ([encoded,gap,from,until])=>{
      const sampleRate=48000, n=Math.ceil((until-from+0.1)*sampleRate);
      const buffer=await new OfflineAudioContext(2,1,sampleRate)
        .decodeAudioData(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer);
      async function render(fill) {
        const ctx=new OfflineAudioContext(2,n,sampleRate);
        const player=createRestTransport({
          state:'running', currentTime:0, destination:ctx.destination,
          createBufferSource:()=>ctx.createBufferSource(),
          createGain:()=>ctx.createGain(),
          createDynamicsCompressor:()=>ctx.createDynamicsCompressor()
        });
        player.load(buffer,mleko.engine.styleTimeline(),mleko.engine.current.rest);
        if (fill) player.arm(gap);
        await player.preview(gap,from,until);
        return ctx.startRendering();
      }
      const dry=await render(false), filled=await render(true), channels=[];
      for (let c=0;c<2;c++){
        const a=dry.getChannelData(c), b=filled.getChannelData(c);
        let first=-1, peak=0, diff=0, signal=0;
        for(let i=0;i<n;i++){
          const d=Math.abs(a[i]-b[i]);
          if(first<0 && d>1e-6)first=i;
          peak=Math.max(peak,Math.abs(b[i]));
          diff+=d*d;
          signal+=a[i]*a[i];
        }
        channels.push({firstChange:first/sampleRate,peak,differenceRms:Math.sqrt(diff/n),
          dryRms:Math.sqrt(signal/n)});
      }
      return {sampleRate,frames:n,channels};
    }""",[b64encode(recording).decode(),chosen,track['offset'],track['offset']+track['length']])
    for channel in mix['channels']:
        assert channel['dryRms']>0 and channel['differenceRms']>0.001 and channel['peak']<=1, mix
        # Allow compressor look-ahead and the first few samples of the cut.
        assert 0 <= channel['firstChange'] - (0.024+crossing-track['offset']) < 0.03, mix
    assert not requests and not errors, (requests,errors)
    print(json.dumps(dict(browser=browser.version,offline=True,muted=True,
        requests=requests,errors=errors,viewports=sizes,gaps=len(baseline),render=mix,
        timing=dict(expected=chosen['time'],scheduled=crossing,source=chosen['sourceTime'],answer=answer),
        diagnostic=diagnostic,checks=['matched previews with and without the fill','tap','change hit','arm','clear','close gaps',
        'reduce motion','mute','edit','undo','redo','export','score drop','open score',
        'silent WAV','MP3 drop','invalid file recovery']),indent=2))
