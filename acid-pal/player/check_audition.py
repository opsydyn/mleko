"""Exercise the matched player offline with real Web Audio nodes in muted Chromium."""
import argparse
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

args = argparse.ArgumentParser(description=__doc__)
args.add_argument("--measure", type=int, choices=[512, 256], help="Measure one uninterrupted pass")
hint = args.parse_args().measure
out = Path(__file__).parent / "dist"
file = out / "Pressure-Resonance.html"
url = "https://localhost/" + file.name
errors = []
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM"),
                                         headless=True, args=["--disable-gpu", "--mute-audio"])
    page = browser.new_page(viewport={"width": 1150, "height": 785})
    page.on("pageerror", lambda err: errors.append(str(err)))

    def serve(route):
        if route.request.url == url:
            route.fulfill(path=file, content_type="text/html")
        else:
            errors.append(route.request.url)
            route.abort()

    page.route("**/*", serve)
    page.add_init_script("""
    window.requested = HINT
    window.starts = []
    window.AudioContext = class extends AudioContext {
      constructor(options) {
        super(requested ? {...options, latencyHint: requested / 48000} : options)
        window.audio = this
        window.gains = []
        window.report = () => ({
          rate: this.sampleRate, base: Math.round(this.baseLatency*this.sampleRate),
          seconds: this.currentTime, stats: this.playbackStats?.toJSON()
        })
      }
      createAnalyser() {
        const node = super.createAnalyser()
        const data = new Float32Array(1024)
        window.peak = () => {
          node.getFloatTimeDomainData(data)
          return Math.max(...data.map(Math.abs))
        }
        return node
      }
      createGain() {
        const gain = super.createGain()
        gains.push(gain)
        return gain
      }
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function(time, offset) {
      if (!starts.length) {
        window.before = report()
        this.addEventListener("ended", () => { window.after = report() }, {once:true})
      }
      starts.push([time, offset, this.buffer.sampleRate, this.buffer.length])
      return start.call(this, time, offset)
    }
    window.levels = () => gains.slice(-4).map(n => n.gain.value)
    """.replace("HINT", json.dumps(hint)))
    page.goto(url)
    page.set_default_timeout(6000)
    page.wait_for_selector("#plate")

    def press(key):
        page.locator("." + key + " button").click()

    def sounding(which):
        page.wait_for_function("""i => starts.length >= 4 && window.peak && peak() > 0.0005 &&
          levels().every((v,j) => Math.abs(v - Number(i===j)) < 1e-5)""", arg=which)

    if hint:
        press("loop")
        press("B")
        press("play")
        sounding(1)
        before = page.evaluate("window.before")
        page.wait_for_function("document.querySelector('.play button').innerText.includes('PLAY')",
                               polling=100, timeout=25000)
        after = page.evaluate("window.after")
        assert page.evaluate("!document.hidden && starts.length === 4")
        row = dict(request=hint, rate=after['rate'], base=after['base'],
                   seconds=round(after['seconds'] - before['seconds'], 4), underruns=None, lostMs=None)
        if before.get('stats') and after.get('stats'):
            a, b = before['stats'], after['stats']
            row.update(underruns=b["underrunEvents"] - a["underrunEvents"],
                       lostMs=round((b["underrunDuration"] - a["underrunDuration"]) * 1000, 2))
        assert 13 < row['seconds'] < 14
        print(json.dumps(row))
    else:
        press("play")
        sounding(0)
        starts = page.evaluate("starts")
        assert len(starts) == 4 and starts[0][1:] == [0, 48000, 649014] and starts == starts[:1] * 4
        press("B")
        sounding(1)
        page.keyboard.press("2")
        sounding(3)
        press("A")
        sounding(2)
        press("blind")
        assert page.locator(".B button").inner_text().strip() == "Y"
        press("B")
        page.wait_for_timeout(120)
        blinded = page.evaluate("levels()")
        press("blind")
        assert page.evaluate("levels()") == blinded
        assert page.evaluate("starts") == starts
        press("saw")
        press("B")
        press("cue1")
        sounding(1)
        assert abs(page.evaluate("starts.at(-1)[1]") - 649014 / 48000 / 4) < 1/48000
        page.wait_for_timeout(380)
        page.screenshot(path=out / "audition.png", full_page=True)
        page.keyboard.press("Space")
        page.wait_for_function("peak() === 0")
        press("play")
        sounding(1)
        assert page.evaluate("starts.at(-1)[1] > 3.7")
        box = page.locator(".timeline [role=slider]").bounding_box()
        page.mouse.click(box["x"] + .92 * box["width"], box["y"] + box["height"] / 2)
        page.wait_for_function("starts.at(-1)[1] > 11.5")
        page.wait_for_timeout(2100)
        sounding(1)
        press("stop")
        page.wait_for_function("peak() === 0")
        page.set_viewport_size({"width": 320, "height": 700})
        page.screenshot(path=out / "audition-mobile.png", full_page=True)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        press("play")
        sounding(1)
        assert page.evaluate("starts.at(-1)[1] === 0")
        press("stop")
        print("Matched playback, same-time starts, switching, blind reveal, seek, pause, loop, mobile and rewind passed.")
    assert not errors, errors
    browser.close()
