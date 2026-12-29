"""Real offline Chain Studio through Chromium, without a physical device guarantee."""
import argparse
import json
import os
from pathlib import Path
import shutil
import tempfile

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("html", type=Path)
parser.add_argument("report", type=Path)
parser.add_argument("--seconds", type=float, default=8)
parser.add_argument("--rounds", type=int, default=1)
parser.add_argument("--frames", nargs="+", type=int, choices=[128,256,512], default=[128,256,512])
parser.add_argument("--native", action="store_true", help="Use the studio 256/512 buttons without changing AudioContext options")
parser.add_argument("--take", type=Path, help="Compare live Replay and single-pass Buffer using a 48 kHz take")
parser.add_argument("--eco", action="store_true", help="Enable Eco using the studio button")
parser.add_argument("--strict", action="store_true", help="Fail after saving if any pass has xruns, unverified block sizes or missing timing")
parser.add_argument("--hide-panel", action="store_true", help="Skip studio layout and paint during measurement")
args = parser.parse_args()
if args.take:
    args.native = True
if args.eco and not args.native:
    parser.error("Use --native with --eco so test overrides do not replace the output hint")
if args.report.exists() or not 3 <= args.seconds <= 240 or args.rounds < 1:
    parser.error("Choose a new report, 3 to 240 seconds and one or more rounds")
origin = "https://localhost/ACID-PAL-Chain.html"
errors = []

def route(req):
    if req.request.url == origin:
        req.fulfill(path=args.html.resolve(), content_type="text/html")
    elif req.request.url.startswith("blob:"):
        req.continue_()
    else:
        errors.append(req.request.url)
        req.abort()

# Test only. Specify both hints without assuming either was honoured.
setup = """
window.AudioContext = class extends AudioContext {
  constructor(opts) {
    const n = window.testFrames
    if(n) opts = {...opts, latencyHint:n/48000, renderSizeHint:n}
    super(opts)
    window.testContext = this
  }
}
window.longTasks = []
new PerformanceObserver(list=>window.longTasks.push(...list.getEntries().map(e=>e.duration)))
  .observe({type:'longtask'})
window.paintStress = enabled => {
  window.longTasks = []
  const canvas=document.createElement('canvas')
  canvas.width=480;canvas.height=220
  canvas.style.cssText='position:fixed;right:0;bottom:0;opacity:.16;pointer-events:none'
  const ctx=canvas.getContext('2d')
  const startXR = testContext.playbackStats?.underrunEvents ?? null
  const startTime = testContext.currentTime
  let paints=0
  if(enabled)document.body.appendChild(canvas)
  const timer=enabled && setInterval(()=>{
    paints++
    for(let i=0;i<1200;i++){
      ctx.fillStyle=i%2?'#fed300':'#1c295d'
      ctx.fillRect((i*23+paints)%480,(i*13)%220,14,6)
    }
  },32)
  window.finishStress=()=>{
    clearInterval(timer)
    canvas.remove()
    const endXR = testContext.playbackStats?.underrunEvents ?? null
    return {window_context_seconds:testContext.currentTime-startTime,
      window_xruns:startXR===null || endXR===null || endXR<startXR ? null : endXR-startXR,
      paints,long_tasks:longTasks.length,longest_task_ms:Math.max(0,...longTasks),
      context_quantum:testContext.renderQuantumSize??null, latency_seconds:testContext.baseLatency}
  }
  window.longTasks.length=0
}
"""

def metrics():
    return {m['name']:m['value'] for m in session.send("Performance.getMetrics")['metrics']}

def button(key):
    return page.locator('.key.'+key+' button')

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM") or shutil.which("chromium"),
                               args=["--mute-audio","--disable-gpu"])
    page=browser.new_page(viewport={"width":1180,"height":1020},accept_downloads=True)
    page.route("**/*",route)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script(setup)
    session=page.context.new_cdp_session(page)
    session.send("Performance.enable")
    page.goto(origin)
    expect(button("jam")).to_be_enabled(timeout=45000)
    if args.take:
        with page.expect_file_chooser() as picker:
            button("open").click()
        picker.value.set_files(args.take.resolve())
        expect(button("buffer")).to_be_enabled(timeout=30000)
    else:
        button("jam").click()
        expect(page.locator(".journalScreen")).to_contain_text("Ghost")
    if args.eco:
        button("eco").click()
    results=[]
    failures=[]
    for rnd in range(args.rounds):
        sizes = [n for n in args.frames if not args.native or n != 128]
        if not sizes:
            parser.error("Studio controls support 256 and 512 only")
        for n in sizes:
            runs = []
            for stress in ([False, True] if rnd % 2 == 0 else [True, False]):
                modes = ["replay", "buffer"] if args.take else ["play"]
                if stress != bool(rnd % 2):
                    modes.reverse()
                runs.extend((stress, mode) for mode in modes)
            for stress, mode in runs:
                if args.native:
                    button("small" if n == 256 else "large").click()
                else:
                    page.evaluate("n=>window.testFrames=n",n)
                button(mode).click()
                if mode == "play":
                    expect(button("conduct")).to_be_enabled(timeout=35000)
                    button("conduct").click()
                    expect(button("conduct")).to_have_text("GUIDING")
                    button("reply0").click()
                    expect(page.locator(".answerDeck")).to_contain_text("ANSWER · Ghost",timeout=15000)
                else:
                    expect(page.locator(".output .state")).to_have_text(
                        "BUFFER" if mode == "buffer" else "REPLAY", timeout=60000)
                cursor = page.locator('.scoreRoll .cell[aria-current="step"]')
                if args.native:
                    expect(cursor).to_have_count(1)
                if args.hide_panel:
                    page.evaluate("document.querySelector('#app').style.display = 'none'")
                start=metrics()
                page.evaluate("on=>paintStress(on)",stress)
                page.wait_for_timeout(args.seconds*1000)
                stats=page.evaluate("finishStress()")
                end=metrics()
                if args.hide_panel:
                    page.evaluate("document.querySelector('#app').style.display = ''")
                    stats["panel_hidden"] = True
                button("stop").click()
                if args.native:
                    expect(cursor).to_have_count(0)
                expect(button("timing")).to_be_enabled(timeout=20000)
                with page.expect_download() as job:
                    button("timing").click()
                path=Path(tmp)/"timing.json"
                job.value.save_as(path)
                row=json.loads(path.read_text())["passes"][-1]
                elapsed=end['Timestamp']-start['Timestamp']
                for key in ('TaskDuration','ScriptDuration','LayoutDuration','RecalcStyleDuration'):
                    stats[key+'_pct']=round(100*(end[key]-start[key])/elapsed,2)
                if args.native:
                    assert row["requested_frames"] == n
                assert abs(stats["window_context_seconds"]-elapsed) < max(1,elapsed*.05), stats
                assert row["eco"] == args.eco
                if args.native and "output_hint_frames" in row:
                    assert row["output_hint_frames"] == (512 if args.eco else n)
                assert row["rendered_frames"] >= 48000 * (args.seconds - 0.5)
                if mode == "buffer":
                    assert row["context_frames"] >= 48000 * (args.seconds - 0.5)
                    assert row["blocks"] is None
                    wrong_size = row["graph_quantum"] != n
                else:
                    assert row["blocks"] > 0
                    wrong_size = (row["min_block_frames"] != n or row["max_block_frames"] != n
                                  or row.get("context_frame_jumps") != 0)
                if wrong_size or row["underruns_during_pass"] != 0 or stats["window_xruns"] != 0:
                    failures.append(dict(round=rnd+1,frames=n,load=stress,mode=mode))
                assert not errors,errors
                assert row["sample_rate"] == 48000 and row["mode"] == mode
                results.append(dict(round=rnd+1,override_frames=None if args.native else n,load=stress,seconds=elapsed,**stats,**row))
                print(mode,n,stress,stats["window_xruns"],row['min_block_frames'],row['max_block_frames'],row['underruns_during_pass'],stats['TaskDuration_pct'],flush=True)
                page.wait_for_timeout(350)
    args.report.write_text(json.dumps(dict(browser=browser.version,player=args.html.name,passes=results,failed_checks=failures),indent=2))
    browser.close()
    if args.strict and failures:
        raise SystemExit(f"Timing gate failed for {len(failures)} passes. See {args.report}")
