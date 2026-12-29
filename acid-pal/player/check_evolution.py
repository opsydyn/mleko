"""Check blind assignment, the embedded masters and live overrides in muted Chromium."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import wave

from playwright.sync_api import sync_playwright

dist = Path(__file__).parent / "dist"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("folder", type=Path, nargs="?", default=dist/"evolution")
parser.add_argument("--full", action="store_true", help="Play the complete matched performance once.")
parser.add_argument("--take", action="store_true", help="Check the studio recording against the original score.")
opts = parser.parse_args()
if opts.take:
    dist = opts.folder
audition = "Pressure-Take-01.html" if opts.take else "Pressure-Evolution.html"
origin = "https://localhost/"
errors = []


def serve(route):
    for name in (audition, "Pressure-Evolution-Live.html"):
        if route.request.url == origin + name:
            route.fulfill(path=dist/name,content_type="text/html")
            return
    errors.append(route.request.url)
    route.abort()


def press(key):
    page.locator("." + key + " button").click()


def sounding(indices):
    page.wait_for_function("""allowed => window.gains && allowed.includes(selected()) &&
      gains.slice(-4).every((g,i)=>Math.abs(g.gain.value-Number(i===selected())) < .0001)""", arg=indices)
    return page.evaluate("selected()")


with sync_playwright() as pw:
    app = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"),
                             headless=True, args=["--mute-audio","--disable-gpu"])
    page = app.new_page(viewport={"width":1110, "height":775})
    page.route("**/*",serve)
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("""
    window.starts=[]
    window.raw=[]
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(time,offset){
      if(!starts.length) window.before=audio.playbackStats?.toJSON()
      starts.push([time,offset])
      raw.push(this.buffer)
      return start.call(this,time,offset)
    }
    window.AudioContext=class extends AudioContext {
      constructor(options) {
        super(options)
        window.requested=Math.round(options.latencyHint*48000)
        window.audio=this
        window.gains=[]
        window.selected=()=>gains.slice(-4).findIndex(g=>g.gain.value===1)
      }
      createGain(){ const n=super.createGain(); gains.push(n); return n }
    }
    """)
    # Allow for four full minutes of base64 PCM passing through Playwright.
    page.goto(origin+audition, timeout=300000)
    page.wait_for_selector("#plate")
    assert page.locator(".A button").inner_text().strip()=="X"
    assert page.locator(".B button").inner_text().strip()=="Y"
    page.screenshot(path=dist/"evolution.png",full_page=True)
    if opts.full:
        press("loop")
    press("play")
    x = sounding([0,1])
    starts = page.evaluate("starts")
    assert len(starts)==4 and starts==starts[:1]*4
    page.keyboard.press("y")
    sounding([1-x])
    press("square")
    sounding([3-x])
    page.keyboard.press("x")
    sounding([2+x])
    press("blind")
    sounding([2+x])
    assert ("TAKE" if opts.take else "EVOLUTION") in page.locator(".B button").inner_text()
    assert page.evaluate("starts")==starts
    press("saw")
    if opts.full:
        page.wait_for_function("document.querySelector('.play button').innerText.includes('PLAY')",timeout=75000)
        print(json.dumps(page.evaluate("""()=>{
          const after=audio.playbackStats?.toJSON()
          return {base:Math.round(audio.sampleRate*audio.baseLatency),
            seconds:audio.currentTime,hidden:document.hidden,
            underruns:after && before ? after.underrunEvents-before.underrunEvents : null,
            lostMs:after && before ? (after.underrunDuration-before.underrunDuration)*1000 : null}
        }""")))
    else:
        press("cue2")
        page.wait_for_function("starts.length===8")
        assert page.evaluate("Math.round(starts[4][1]*48000)")==16*80000
        press("play")
        page.keyboard.press("Space")
        page.wait_for_function("starts.length===12")
        press("blind")
        press("stop")
    actual = page.evaluate("""async()=>Promise.all(raw.slice(0,4).map(async b=>{
      const pcm=b.getChannelData(0), data=new Uint8Array(b.length*3)
      for(let j=0,i=0;j<b.length;j++){
        const x=pcm[j]*8388608
        data[i++]=x&255; data[i++]=(x>>8)&255; data[i++]=(x>>16)&255
      }
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),k=>k.toString(16).padStart(2,'0')).join('')
    }))""")
    desired = []
    for osc in ("saw","square"):
        for voice in (("score","take") if opts.take else ("fitted","evolution")):
            with wave.open(str(opts.folder/f"raw/{osc}-{voice}.wav")) as wav:
                assert wav.getnframes()==2880000
            # FFmpeg can write WAVEFORMATEXTENSIBLE. PCM is the final chunk.
            body=(opts.folder/f"{osc}-{voice}.wav").read_bytes()
            desired.append(hashlib.sha256(body[-8640000:]).hexdigest())
    assert desired==actual
    page.set_viewport_size({"width":320,"height":700})
    page.screenshot(path=dist/"evolution-mobile.png",full_page=True)
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    if opts.take:
        assert not errors, errors
        print("Four matched masters verified. Blind switching, reveal and mobile layout passed.")
        app.close()
        raise SystemExit(0)
    page.goto(origin+"Pressure-Evolution-Live.html")
    page.wait_for_selector("#plate")
    page.screenshot(path=dist/"evolution-live-mobile.png",full_page=True)
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    for slider in page.locator(".dial [role=slider]").all():
        slider.press("ArrowUp")
    assert page.locator(".channel.manual").count()==5
    press("reset")
    assert page.locator(".channel.manual").count()==0
    page.set_viewport_size({"width":1110,"height":775})
    page.screenshot(path=dist/"evolution-live.png",full_page=True)
    page.set_default_timeout(8000)
    assert page.locator(".dial [role=slider]").count()==5
    press("play")
    page.wait_for_function("document.querySelector('.trim').innerText.includes('BASE')")
    assert page.evaluate("requested===512")
    for slider in page.locator(".dial [role=slider]").all():
        slider.press("ArrowUp")
    assert page.locator(".channel.manual").count()==5
    page.locator(".channel.manual .mode button").first.click()
    assert page.locator(".channel.manual").count()==4
    press("reset")
    assert page.locator(".channel.manual").count()==0
    page.wait_for_function("!document.querySelector('.db').innerText.includes('∞')")
    press("stop")
    press("square")
    press("small")
    press("play")
    page.wait_for_function("requested===256 && !document.querySelector('.db').innerText.includes('∞')")
    press("stop")
    assert not errors,errors
    app.close()
print("All four WAVs match. Blind selection and reveal, clock, mobile layout and five live overrides passed.")
