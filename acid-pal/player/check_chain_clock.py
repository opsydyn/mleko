"""Control for the 40-second Chromium playback test. No ACID PAL code runs."""
import json
import os
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

dist = Path(os.environ.get('ACID_PAL_DIST', Path(__file__).parent / 'dist')).resolve()
origin = 'https://localhost/clock.html'


def local(route):
    url = route.request.url
    if url == origin:
        route.fulfill(body='<button>Run clock</button>', content_type='text/html')
    elif url.startswith('blob:https://localhost/'):
        route.continue_()
    else:
        route.abort()


with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
        args=['--mute-audio', '--disable-gpu'],
    )
    page = browser.new_page(viewport={'width': 1180, 'height': 958})
    page.route('**/*', local)
    page.goto(origin)
    page.evaluate("""
    () => {
      document.querySelector('button').onclick = async () => {
        try {
          const audio = new AudioContext({sampleRate:48000, latencyHint:512/48000})
          const code = `
            class Quiet extends AudioWorkletProcessor {
              constructor() {
                super()
                this.frames = 0
                this.blocks = 0
                this.port.onmessage = () => { this.running = true }
                this.port.postMessage('ready')
              }
              process(_, outputs) {
                if (!this.running) return true
                // The browser supplies zeroed output. Only count its frames.
                this.frames += outputs[0][0].length
                this.blocks++
                if (this.frames < 1920000) return true
                this.port.postMessage({frames:this.frames, blocks:this.blocks})
                return false
              }
            }
            registerProcessor('quiet', Quiet)
          `
          const url = URL.createObjectURL(new Blob([code], {type:'text/javascript'}))
          await Promise.all([audio.resume(), audio.audioWorklet.addModule(url)])
          URL.revokeObjectURL(url)
          const node = new AudioWorkletNode(audio, 'quiet', {
            numberOfInputs:0, outputChannelCount:[1]
          })
          let start, before
          node.port.onmessage = async ({data}) => {
            if (data === 'ready') {
              node.connect(audio.destination)
              before = audio.playbackStats?.underrunEvents ?? null
              start = performance.now()
              node.port.postMessage('start')
              return
            }
            const after = audio.playbackStats?.underrunEvents ?? null
            const result = {
              mode:'silent control', ...data, elapsed_ms:performance.now()-start,
              sample_rate:audio.sampleRate, requested_frames:512,
              base_latency_seconds:audio.baseLatency, output_latency_seconds:audio.outputLatency,
              underruns_before_start:before, underruns_at_finish:after,
              underruns_during_pass:before===null || after===null || after<before ? null : after-before
            }
            await audio.close()
            window.result = result
          }
        } catch(e) { window.result = {error:String(e)} }
      }
    }
    """)
    page.get_by_role('button').click()
    page.wait_for_function('window.result !== undefined', timeout=75000)
    result = page.evaluate('window.result')
    result['chromium'] = browser.version
    browser.close()
    print(result)
    assert result['frames'] == 1920000 and result['sample_rate'] == 48000
    dist.mkdir(parents=True, exist_ok=True)
    (dist / 'chromium-control.json').write_text(json.dumps(result, indent=2) + '\n')
