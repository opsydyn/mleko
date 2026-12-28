"""Exercise the real Web Audio clock. Uses an explicit cue, independently of detection."""
from base64 import b64encode
import json
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
body = (root / 'src/rest-transport.mjs').read_text().replace('export function', 'function', 1)
meta = json.loads((root / 'assets/track.json').read_text())
sample = meta['kicks'][0][0] / meta['sr']
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda req: errors.append(req.url[:80]))
    page.set_content('<button id="run">Run</button>')
    page.add_script_tag(content=body)
    page.evaluate("""async ([data,sample,bpm]) => {
      const ctx = new AudioContext({sampleRate:48000});
      await ctx.suspend();
      const buffer = await ctx.decodeAudioData(Uint8Array.from(atob(data), c=>c.charCodeAt(0)).buffer);
      const hits=[], starts=[], stops=[];
      const start=AudioBufferSourceNode.prototype.start;
      const stop=AudioBufferSourceNode.prototype.stop;
      AudioBufferSourceNode.prototype.start=function(when,offset,length) {
        starts.push({when,offset,length});
        return start.call(this,when,offset,length);
      };
      AudioBufferSourceNode.prototype.stop=function(when) {
        stops.push(when);
        return stop.call(this,when);
      };
      const t = createRestTransport(ctx,{
        onHit:(gap,kind,at)=>hits.push({kind,at}),
        onEnded:()=>window.done=true,
      });
      const grid={beatAt:t=>t*bpm/60,secondsAt:b=>b*60/bpm};
      t.load(buffer,grid,{length:0.5,gain:0.7});
      const cue={time:sample+1,sourceTime:sample};
      t.arm(cue);
      t.seek(cue.time-0.35);
      window.test={ctx,t,cue,starts,hits,stops};
      document.querySelector('#run').onclick=()=>t.play();
    }""", [b64encode((root / 'assets/loop.mp3').read_bytes()).decode(),sample,meta['bpm']])
    assert page.evaluate("()=>test.ctx.state==='suspended' && !test.starts.length")
    page.click('#run')
    page.wait_for_function('()=>test.hits.length===1',timeout=8000)
    info = page.evaluate("""async () => {
      const {t,cue,starts,hits,stops}=test;
      t.seek(cue.time-1);
      const scheduled = starts.at(-1).when;
      t.muted=true;
      const cancelled=stops.at(-1);
      const mutedTap=await t.tap(cue);
      t.pause();
      t.muted=false;
      const held=t.time;
      await t.audition(cue);
      await t.tap(cue);
      const paused=t.time===held && !t.playing;
      t.seek(t.duration-0.15);
      await t.play();
      return {scheduled,cancelled,mutedTap,paused,starts,hits};
    }""")
    page.wait_for_function('()=>window.done && test.t.ended && !test.t.playing',timeout=8000)
    page.evaluate('()=>test.ctx.close()')
    assert not errors, errors
    assert info['cancelled'] < info['scheduled'] and info['paused'] and not info['mutedTap']
    assert [e['kind'] for e in info['hits']] == ['armed','tap']
    assert len(info['starts']) == 7
    track, answer = info['starts'][:2]
    delta = answer['when'] - track['when'] + track['offset']
    assert abs(delta - (sample+1)) < 1e-8
    assert abs(answer['offset'] - sample) < 1e-8
    assert abs(answer['length'] - 30/meta['bpm']) < 1e-8
    print(json.dumps(dict(browser=browser.version, errors=errors, ended=True, **info), indent=2))
