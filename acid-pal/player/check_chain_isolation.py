"""Measure the shipped Chromium worklet and panel separately using one take.

Use a new page per pass. The clock substitute plays silence and feeds the real
panel previously observed readouts at the corresponding sample positions.
All instrumentation is installed by Playwright, outside the distributed app.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

origin = 'https://localhost/ACID-PAL-Chain.html'
clock = """
class Clock extends AudioWorkletProcessor {
  constructor({processorOptions:{trace}}) {
    super()
    this.frames = this.blocks = this.i = 0
    this.go = false
    this.port.onmessage = ({data}) => {
      if (data === 'start') this.go = true
      if (!(data instanceof Float64Array)) return
      while (this.i + 1 < trace.length && trace[this.i + 1][13] <= this.frames) this.i++
      if (this.frames >= 1920000) {
        this.port.postMessage({frame:this.frames, blocks:this.blocks, size:this.size, minSize:this.size,
          maxSize:this.size, done:true, frames:this.frames, values:trace[this.i].slice(0,5),
          step:15, bar:24, peak:0, moves:0, pattern:19, pending:0, latched:0, frameJumps:0})
      } else {
        data.set(trace[this.i])
        data[13] = this.frames
        data[58] = this.size || 0
        data[59] = this.blocks
        data[61] = data[62] = data[58]
        this.port.postMessage(data, [data.buffer])
      }
    }
    this.port.postMessage('ready')
  }
  process(_, outputs) {
    if (this.go && this.frames < 1920000) {
      this.size = outputs[0][0].length
      this.frames += this.size
      this.blocks++
    }
    return true
  }
}
registerProcessor('acid-pal-chain', Clock)
"""
probe = """
({mode, trace, code, period}) => {
  const panel = mode==='panel' || mode==='full' || mode==='eco'
  const quiet = mode==='clock' || mode==='panel'
  const stats = {mode, period, reads:0, long_tasks:0, longest_task_ms:0, hidden:false}
  let measuring = false
  const observer = new PerformanceObserver(list=>{
    if (!measuring) return
    for (const task of list.getEntries()) {
      stats.long_tasks++
      stats.longest_task_ms = Math.max(stats.longest_task_ms,task.duration)
    }
  })
  observer.observe({entryTypes:['longtask']})
  document.addEventListener('visibilitychange',()=>{if(document.hidden) stats.hidden=true})
  if (mode==='loop') {
    // Take 01 / All / Listen runs entirely on a buffer source once ready.
    // Measure one revolution. There is deliberately no AudioWorklet here.
    const startNode = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function(...args) {
      const ctx=this.context
      const start = performance.now()
      const t = ctx.currentTime
      stats.frames = this.buffer.length
      stats.blocks = null
      stats.rate = ctx.sampleRate
      stats.before = ctx.playbackStats?.underrunEvents ?? null
      const before = ctx.playbackStats?.underrunDuration
      stats.base_frames = Math.round(ctx.baseLatency * stats.rate)
      startNode.apply(this,args)
      measuring = true
      const timer = setInterval(()=>{
        if (ctx.currentTime-t < this.buffer.duration) return
        clearInterval(timer)
        measuring = false
        stats.elapsed_ms = performance.now()-start
        stats.xruns = stats.before===null ? null : ctx.playbackStats.underrunEvents-stats.before
        stats.underrun_seconds = before===undefined ? null : ctx.playbackStats.underrunDuration-before
        window.measurement = {stats,capture:[]}
      },50)
    }
  }
  window.AudioContext = class extends AudioContext {
    constructor(opts) {
      super(opts)
      if (Math.round(opts.latencyHint * 48000) !== period) throw Error('Wrong request')
      if (quiet) {
        const load = this.audioWorklet.addModule.bind(this.audioWorklet)
        this.audioWorklet.addModule = async () => {
          const url = URL.createObjectURL(new Blob([code],{type:'text/javascript'}))
          try { await load(url) } finally { URL.revokeObjectURL(url) }
        }
      }
    }
  }
  window.AudioWorkletNode = class extends AudioWorkletNode {
    constructor(ctx, name, opts) {
      if (quiet) opts.processorOptions = {trace}
      super(ctx,name,opts)
      const capture = []
      let start, before, previous, count
      this.port.addEventListener('message', evt => {
        const msg = evt.data
        const now = performance.now()
        if (msg==='ready') {
          stats.rate = ctx.sampleRate
          stats.base_frames = Math.round(ctx.baseLatency * stats.rate)
          stats.before = previous = ctx.playbackStats?.underrunEvents ?? null
          before = ctx.playbackStats?.underrunDuration
          start = now
          stats.miss_frames = []
          measuring = true
          return
        }
        if (msg.ack) return
        // The app decodes a single transferable status packet on the UI
        // thread. The last message carries the completed pass as an object.
        const frame = msg.done ? msg.frame : msg[13]
        stats.reads++
        count = ctx.playbackStats?.underrunEvents ?? null
        if (count !== previous) {
          stats.miss_frames.push([frame,count-previous])
          previous = count
        }
        if (mode==='engine' && !msg.done) capture.push(Array.from(msg))
        if (msg.done) {
          measuring = false
          stats.frames = msg.frame
          stats.min_size = msg.minSize
          stats.max_size = msg.maxSize
          stats.blocks = msg.blocks
          stats.elapsed_ms = now-start
          stats.xruns = count===null || stats.before===null ? null : count-stats.before
          stats.underrun_seconds = before===undefined ? null : ctx.playbackStats.underrunDuration-before
          window.measurement = {stats,capture}
        } else if (!panel) {
          evt.stopImmediatePropagation()
          setTimeout(()=>this.port.postMessage(msg,[msg.buffer]), 60)
        }
      })
    }
  }
}
"""


def linux_cpu():
    """Optional aggregate counters, sampled outside the browser and audio thread."""
    snapshot = {}
    try:
        # The guest columns are already included in user/nice. Count only
        # the first eight fields, ending with time stolen by the hypervisor.
        with Path('/proc/stat').open() as counters:
            ticks = [int(x) for x in counters.readline().split()[1:9]]
        if len(ticks) == 8:
            snapshot.update(total_ticks=sum(ticks), steal_ticks=ticks[7])
    except (OSError, ValueError):
        pass
    try:
        stats = Path('/sys/fs/cgroup/cpu.stat').read_text().splitlines()
        for line in stats:
            key, value = line.split()
            if key in ('nr_periods', 'nr_throttled', 'throttled_usec'):
                snapshot[key] = int(value)
    except (OSError, ValueError):
        pass
    return snapshot


def run(browser, html, period, mode, trace):
    page = browser.new_page(viewport={'width': 1180, 'height': 958})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*', lambda r: r.fulfill(body=html, content_type='text/html')
               if r.request.url == origin else r.abort())
    try:
        page.goto(origin)
        page.locator('.key.edit button').click(timeout=45000)
        page.evaluate(probe, dict(mode=mode, trace=trace, period=period, code=clock))
        page.locator('.example button').click()
        if mode == 'eco':
            page.locator('.eco button').click()
        page.locator(('.small' if period == 256 else '.large') + ' button').click()
        before = linux_cpu()
        page.locator('.listen button' if mode == 'loop' else '.replay button').click()
        page.wait_for_function('window.measurement !== undefined', polling=250, timeout=80000)
        after = linux_cpu()
        data = page.evaluate('window.measurement')
        row = data['stats']
        # Includes preparation. These are aggregate host/guest counters,
        # never a count of lost audio frames or proof of a particular cause.
        row['linux_cpu'] = {k: v-before[k] for k, v in after.items()
                            if k in before and v >= before[k]} or None
        assert not errors, errors
        assert row['frames'] == 1920000 and row['rate'] == 48000 and not row['hidden'], row
        if mode == 'loop':
            assert row['blocks'] is None
            page.locator('.stop button').click()
        else:
            quantum = row['min_size']
            assert quantum == row['max_size'] and quantum in (128, 256, 512), row
            assert row['blocks'] * quantum == row['frames'] and row['reads'] > 1, row
        return row, data['capture']
    finally:
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('html', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--periods', nargs='+', type=int, choices=[256, 512], default=[512, 256])
    parser.add_argument('--modes', nargs='+', choices=['engine', 'panel', 'clock', 'full', 'loop', 'eco'],
                        default=['engine', 'panel', 'clock', 'full'])
    args = parser.parse_args()
    html = args.html.read_bytes()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
                                     args=['--mute-audio', '--disable-gpu'])
        rows = []
        report = dict(browser=browser.version, sha256=hashlib.sha256(html).hexdigest(), passes=rows)
        for period in args.periods:
            trace = []
            for mode in args.modes:
                if mode in ('clock', 'panel') and not trace:
                    parser.error('Run engine before clock or panel to obtain the telemetry trace.')
                row, capture = run(browser, html, period, mode, trace)
                if capture:
                    trace = capture
                rows.append(row)
                print(json.dumps(row), flush=True)
                args.output.write_text(json.dumps(report, indent=2)+'\n')
        browser.close()
