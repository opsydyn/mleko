"""Exercise the real single voice in a visible muted Chromium tab with no external requests."""
import argparse
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--frames", type=int, choices=[256, 512], default=512)
parser.add_argument("--loops", type=int, choices=range(1, 6), default=5)
args = parser.parse_args()
origin = 'https://localhost/'
errors = []


def serve(route):
    url = route.request.url
    if url == origin:
        route.fulfill(body="<button>Start</button>", content_type="text/html")
    elif url == origin + "voice.wasm":
        route.fulfill(path=root / "dist/scalar.wasm", content_type="application/wasm")
    elif url == origin + "solo.js":
        route.fulfill(path=root / "solo.js", content_type="text/javascript")
    else:
        route.abort()
        errors.append(url)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"), headless=True,
                                  args=["--disable-gpu", "--mute-audio"])
    page = browser.new_page()
    page.on("pageerror", lambda e: (errors.append(str(e)), print(e)))
    page.on("console", lambda e: print(e.text, flush=True))
    page.route("**/*", serve)
    page.goto(origin)
    page.evaluate("""([frames, loops]) => {
      const sleep = ms => new Promise(r => setTimeout(r, ms))
      async function run() {
        const c = new AudioContext({sampleRate: 48000, latencyHint: frames/48000})
        const url = URL.createObjectURL(await (await fetch('solo.js')).blob())
        const [module] = await Promise.all([
          WebAssembly.compileStreaming(fetch('voice.wasm')), c.audioWorklet.addModule(url), c.resume()])
        URL.revokeObjectURL(url)
        const node = new AudioWorkletNode(c, 'acid-pal-solo', {
          numberOfInputs:0, outputChannelCount:[1], processorOptions:{module, loops} })
        let failure = false
        node.onprocessorerror = e => { failure = true; console.log('processor error ' + e.message) }
        const port = node.port
        const read = () => new Promise(resolve => port.onmessage = e => resolve(e.data))
        if (await Promise.race([read(), sleep(4000)]) !== 'ready') throw Error('processor did not start')
        const meter = c.createAnalyser()
        meter.fftSize = 2048
        const signal = new Float32Array(meter.fftSize)
        node.connect(meter).connect(c.destination)
        await sleep(300)
        console.log('Worklet ready at ' + c.currentTime)
        let peak = 0, hidden = document.hidden, moves = 0, minute = 0
        const before = c.playbackStats?.toJSON()
        const start = c.currentTime
        port.postMessage('play')
        // All five independent control lanes move at 25 Hz in wall time.
        const automation = setInterval(() => {
          const t = c.currentTime - start
          if (t >= 60 * loops) return
          const v = [340*Math.exp(1.2*Math.sin(t*1.7)), .79+.205*Math.sin(1.9*t),
                     .48+.27*Math.sin(2.1*t), 277+170*Math.cos(.95*t), .78+.22*Math.cos(3.5*t)]
          for (let k=0;k<5;k++) port.postMessage([k,v[k]])
          moves += 5
        },40)
        let row
        do {
          await sleep(80)
          if (failure) throw Error('processor failed')
          hidden ||= document.hidden
          const answer = read()
          port.postMessage('read')
          row = await Promise.race([answer,sleep(1500)])
          if (!row || (c.currentTime-start > 2 && row.frame === 0)) throw Error('stalled worklet')
          meter.getFloatTimeDomainData(signal)
          for (const x of signal) peak = Math.max(peak,Math.abs(x))
          if (row.frame >= 2880000 * (minute+1)) {
            minute++
            console.log('Minute ' + minute + ' completed at frame ' + row.frame)
          }
        } while (row.frame < 2880000*loops)
        clearInterval(automation)
        const after = c.playbackStats?.toJSON()
        const result = {
          requested:frames, rate:c.sampleRate, base:Math.round(c.baseLatency*c.sampleRate),
          seconds:c.currentTime-start, rendered:row.frame, controls:row.controls, posted:moves,
          minQuantum:row.min, maxQuantum:row.max, hidden, peak,
          underruns:before && after ? after.underrunEvents-before.underrunEvents : null,
          lostMs:before && after ? 1000*(after.underrunDuration-before.underrunDuration) : null }
        port.postMessage('close')
        await c.close()
        return result
      }
      document.querySelector('button').onclick = () => run().then(r => window.result = r).catch(e => window.result = {error: String(e)})
    }""", [args.frames, args.loops])
    page.click('button')
    page.wait_for_function("window.result", timeout=60000*args.loops+30000)
    result = page.evaluate("result")
    print(json.dumps(result))
    assert "error" not in result, result
    assert not errors, errors
    assert not result["hidden"] and result["rendered"] == 2880000 * args.loops
    assert 0.01 < result["peak"] <= 1 and result["controls"] > 5000 * args.loops
    assert result["controls"] <= result["posted"]
    browser.close()
