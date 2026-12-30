"""Measure Trace automation in the packaged player's real stereo output.

The renders use the same bundled pair and transport. Only the score
changes. PCM stays inside offline Chromium. A muted speaker alone would
not verify either the scheduled changes or the protected output.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright
from conductor_render import render, latency_frames, parity_check

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--reference', type=Path, default=root / 'dist/Carbon-Port.html',
                    help='Original Port player to compare with the score without gestures')
parser.add_argument('--recorded',type=Path,help='Pass exported by the companion MIDI and OSC test')
parser.add_argument('--longplay', action='store_true')
args = parser.parse_args()
name='Longplay' if args.longplay else 'Trace'
player = (root / f'dist/Carbon-{name}.html').read_bytes()
reference = args.reference.read_bytes()
source = (root / f'{name}.mleko').read_text()
port = (root / 'Port.mleko').read_text()
seconds = 10
report = dict(playerSHA256=hashlib.sha256(player).hexdigest(),
              referenceSHA256=hashlib.sha256(reference).hexdigest(),
              errors=[], requests=[], runs={})

# Only the shipped Trace example uses this known one-statement-per-line layout.
# Apply each variant through the real score editor and compiler.
plain = ''.join(line for line in source.splitlines(keepends=True)
                if not line.lstrip().startswith('gesture('))
assert plain != source


def variant(statements):
    start = '    control(mix.position,'
    assert start in plain
    return plain.replace(start, ''.join('    ' + line + '\n' for line in statements) + start, 1)


trim = variant(['gesture(mix.volume, 1beat, 0.5, hold)',
                'gesture(mix.volume, 4beat, 0, hold)',
                'gesture(mix.volume, 8beat, 1, release)'])
# A short cut entirely between two transport rows on the demo clock.
micro = variant(['gesture(mix.volume, 4beat, 0, hold)',
                 'gesture(mix.volume, 4.007beat, 1, release)'])
# Suppress just the drum buses on both sides, regardless of which one the
# adaptive arrangement selects. No master or crossfader changes in this run.
stems = variant([f'gesture({deck}.drums, {beat}beat, {value}, {curve})'
                 for deck in ('dawn', 'dusk')
                 for beat, value, curve in [(2, 0, 'hold'), (6, 1, 'release')]])

compare = """({seconds,latency})=>{
  const {renderPort:port,renderPlain:plain,renderScore:score,renderTrim:trim,renderStems:stems}=window;
  const sr=port.buffer.sampleRate, start=port.launch+latency, frames=seconds*sr;
  const clocks=JSON.stringify(port.points);
  if(latency<0 || sr!==48000 || port.points.some(row=>!row.every(Number.isFinite)))
    throw Error('Bad clock or latency');
  for(const run of [plain,score,trim,stems]){
    if(run.launch!==port.launch || run.buffer.sampleRate!==sr || run.buffer.length<start+frames ||
        JSON.stringify(run.points)!==clocks || JSON.stringify(run.beats)!==JSON.stringify(port.beats))
      throw Error('Launch, playheads, pitch or musical clock differed');
  }
  const beat=n=>{
    const row=port.beats.findIndex(t=>t>=n);
    if(row<0)throw Error('Missing beat '+n);
    if(!row)return 0;
    // Locate the beat inside this clock row. Rounding up to the next
    // scheduler tick would hide a missing short cut or an early release.
    const a=port.beats[row-1],b=port.beats[row];
    return Math.round((row-1+(n-a)/(b-a))*sr/100);
  };
  if(!trim.trims.every((v,i)=>{
    const t=trim.beats[i];
    return v===(t<1 ? 1 : t<4 ? .5 : t<8 ? 0 : 1);
  }))throw Error('Wrong trim clock');
  const db=v=>Number((10*Math.log10(Math.max(1e-20,v))).toFixed(4));
  const guard=.06*sr;
  // Measure samples after the limiter, compressor and all echo returns.
  // Exclude the two ramp boundaries in the steady-state windows.
  function measure(run,lo=0,hi=frames){
    const l=run.buffer.getChannelData(0),r=run.buffer.getChannelData(1);
    const a=plain.buffer.getChannelData(0),b=plain.buffer.getChannelData(1);
    let xy=0,xx=0,yy=0,diff=0,peak=0,clipped=0,quiet=0,longest=0,end=0;
    for(let i=lo;i<hi;i++){
      const j=start+i;
      const x=l[j],y=r[j],p=Math.max(Math.abs(x),Math.abs(y));
      if(!Number.isFinite(p))throw Error('Nonfinite output at '+i);
      peak=Math.max(peak,p);
      if(p>=1)clipped++;
      xx+=x*x+y*y; yy+=a[j]**2+b[j]**2; xy+=x*a[j]+y*b[j];
      diff+=(x-a[j])**2+(y-b[j])**2;
      quiet=p<.0001?quiet+1:0;
      if(quiet>longest){longest=quiet;end=i+1;}
    }
    const n=2*(hi-lo);
    return {startFrame:lo,frames:hi-lo,peak,clippedFrames:clipped,
      rmsDbFS:db(xx/n),baselineDbFS:db(yy/n),differenceDbFS:db(diff/n),
      levelMatchedDifferenceDb:xx&&yy?db(2-2*xy/Math.sqrt(xx*yy)):null,
      longestQuietMs:1000*longest/sr,quietStart:end-longest,quietEnd:end};
  }
  const recorded=window.renderCaptured;
  if(recorded && JSON.stringify(recorded.points)!==clocks)throw Error('Different recorded clock');
  const gate=measure(trim),cut=measure(window.renderMicro,beat(4)-480,beat(4)+480);
  const micro={startFrame:beat(4),endFrame:beat(4.007),
    observedStart:cut.quietStart,observedEnd:cut.quietEnd,
    startErrorSamples:cut.quietStart-beat(4),endErrorSamples:cut.quietEnd-beat(4.007),
    rowsDuringCut:window.renderMicro.trims.filter(v=>v===0).length};
  return {micro,sampleRate:sr,analysisFrames:frames,latencyFrames:latency,matchedClockRows:port.points.length,
    recorded:recorded?measure(recorded):null,baseline:measure(plain),choreography:measure(score),opening:measure(score,0,3*sr),
    faderRange:[Math.min(...score.mixes),Math.max(...score.mixes)],
    afterRelease:measure(score,beat(17),frames),
    drumCut:measure(stems,beat(2)+guard,beat(6)-guard),stemRun:measure(stems),
    volume:{half:measure(trim,beat(1)+guard,beat(4)-guard),
      zero:measure(trim,beat(4)+guard,beat(8)-guard),
      released:measure(trim,beat(8)+guard,frames),clippedFrames:gate.clippedFrames,
      muteEdgeErrorMs:1000*(gate.quietStart-beat(4))/sr,
      releaseEdgeErrorMs:1000*(gate.quietEnd-beat(8))/sr}};
}"""

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    report['chromium'] = browser.version
    page = browser.new_page(offline=True, reduced_motion='reduce')
    page.on('pageerror', lambda e: report['errors'].append(str(e.stack or e)))
    page.on('request', lambda r: report['requests'].append(r.url[:80]))
    variants = [('Port', None), ('Plain', plain), ('Score', None), ('Trim', trim), ('Stems', stems), ('Micro', micro)]
    if args.recorded:
        variants.append(('Captured', args.recorded.read_text()))
        report['recordedSHA256'] = hashlib.sha256(args.recorded.read_bytes()).hexdigest()
    for tag, edit in variants:
        is_port = tag == 'Port'
        run = render(page, reference if is_port else player, port if is_port else source,
                     seconds, 'render'+tag, edit=edit)
        assert run['stats']['misses'] == run['stats']['lateStarts'] == 0
        assert run['volume'] == .72
        report['runs'][tag] = run
        print('Rendered', tag, flush=True)
    report['parity'] = parity_check(page, 'renderPort', 'renderPlain')
    report.update(page.evaluate(compare, dict(seconds=seconds, latency=latency_frames(page))))

print(json.dumps(report, indent=2, allow_nan=False))
assert not report['errors'] and not report['requests']
assert report['parity']['peakSampleError'] < 1e-6
assert report['matchedClockRows'] == seconds*100
assert report['faderRange'][0] < .19 and report['faderRange'][1] > .81
for key in ['baseline', 'choreography', 'stemRun', 'opening', 'afterRelease', 'drumCut']:
    window = report[key]
    assert window['clippedFrames'] == 0 and window['longestQuietMs'] < 20, window
    assert min(window['rmsDbFS'], window['baselineDbFS']) > -55
for key in ['opening', 'drumCut']:
    assert report[key]['differenceDbFS'] > -60
    assert report[key]['levelMatchedDifferenceDb'] > -35
# By beat 17 the original mix is back and any changed echo tails have cleared.
assert report['afterRelease']['differenceDbFS'] < -90
if args.recorded:
    assert report['recorded']['clippedFrames']==0
    assert report['recorded']['rmsDbFS']>-55 and report['recorded']['differenceDbFS']>-55
volume = report['volume']
assert volume['clippedFrames'] == 0
assert volume['zero']['peak'] < 1e-6 and volume['zero']['baselineDbFS'] > -55
# One brief dropout between rows has to survive at the PCM boundary.
cut = report['micro']
assert cut['rowsDuringCut'] == 0 and cut['endFrame'] - cut['startFrame'] > 96, cut
assert max(abs(cut[k]) for k in ('startErrorSamples','endErrorSamples')) <= 3, cut
assert max(abs(volume[k]) for k in ['muteEdgeErrorMs','releaseEdgeErrorMs']) < .1
half, released = volume['half'], volume['released']
assert abs(half['rmsDbFS']-half['baselineDbFS']+6.0206) < .25
assert abs(released['rmsDbFS']-released['baselineDbFS']) < .25
assert released['differenceDbFS'] < -90
assert max(half['longestQuietMs'],released['longestQuietMs']) < 20
path = root / f'evidence/conductor-{name.lower()}-render.json'
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
