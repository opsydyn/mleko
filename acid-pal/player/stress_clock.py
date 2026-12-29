"""Muted Chromium control experiment with no Studio, Wasm, timers driving audio or DSP."""
import argparse
import json
import os
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("report", type=Path)
parser.add_argument("--seconds", type=int, default=30)
args = parser.parse_args()
if args.report.exists() or not 3 <= args.seconds <= 240:
    parser.error("Choose a new report path and 3 to 240 seconds")
origin = "https://localhost/clock-control"
probe = """
async ([size, output, seconds]) => {
  const context = new AudioContext({sampleRate:48000, renderSizeHint:size, latencyHint:output/48000})
  const code = `
    registerProcessor('probe', class extends AudioWorkletProcessor {
      constructor() {
        super()
        this.blocks = 0
        this.min = Infinity
        this.max = 0
        this.port.onmessage = () => this.port.postMessage([this.blocks,this.min,this.max])
      }
      process(_, outputs) {
        const out = outputs[0][0]
        this.blocks++
        this.min = Math.min(this.min,out.length)
        this.max = Math.max(this.max,out.length)
        // Non-silent graph at very low amplitude in a muted browser.
        out[0] = 0.00001
        return true
      }
    })
  `
  const url = URL.createObjectURL(new Blob([code],{type:'text/javascript'}))
  try {
    await Promise.all([context.resume(),context.audioWorklet.addModule(url)])
    const node = new AudioWorkletNode(context,'probe',{numberOfInputs:0,outputChannelCount:[1]})
    const snapshot = () => new Promise(resolve => {
      node.port.onmessage = e => resolve(e.data)
      node.port.postMessage(0)
    })
    node.connect(context.destination)
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
    await wait(500)
    const [before] = await snapshot()
    const start = context.playbackStats?.underrunEvents
    const time = context.currentTime
    await wait(seconds*1000)
    const [after,min,max] = await snapshot()
    const end = context.playbackStats?.underrunEvents
    return {size,output_hint_frames:output,base_latency_seconds:context.baseLatency,
      seconds:context.currentTime-time,blocks:after-before,min,max,
      xruns:end>=start ? end-start : null}
  } finally {
    URL.revokeObjectURL(url)
    await context.close()
  }
}
"""
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.environ.get("CHROMIUM") or shutil.which("chromium"),
        args=["--mute-audio", "--disable-gpu", "--autoplay-policy=no-user-gesture-required"],
    )
    page = browser.new_page()
    page.route(origin, lambda route: route.fulfill(body="<title>Clock</title>", content_type="text/html"))
    page.goto(origin)
    results = []
    for size, output in [(256, 256), (256, 512), (512, 512)]:
        row = page.evaluate(probe, [size, output, args.seconds])
        assert row["blocks"] > 0 and row["seconds"] >= args.seconds - 0.5, row
        results.append(row)
        print(row, flush=True)
    args.report.write_text(json.dumps(dict(browser=browser.version, passes=results), indent=2))
    browser.close()
