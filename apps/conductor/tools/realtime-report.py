"""Generate a standalone comparison from the measured Phase 3 runs."""
import hashlib
import json
from pathlib import Path
from string import Template

root = Path(__file__).resolve().parents[1]
evidence = root / 'evidence'
digest = hashlib.sha256((root/'dist/Carbon-Conductor.html').read_bytes()).hexdigest()

def data(name, current=True):
    record = json.loads((evidence/f'conductor-{name}.json').read_text())
    if current:
        assert record['playerSHA256'] == digest and not record['errors'], name
    return record

def run(leader):
    row = data('run-'+leader)
    assert row['leader']==leader and all(row['checks'].values())
    history = [h for h in row['history'] if h['sec']<90]
    assert [h['sec'] for h in history]==list(range(90))
    # Each column is the minimum scheduling lead for one second of audio.
    chart = ' '.join(f'M{h["sec"]+.5} 0 V{h["lead"]}' for h in history)
    stats = row['stats']
    return f'''<article id="run{leader}" aria-label="Deck {leader} leading">
      <div class="values"><div>{row["starts"]:,}<small>source starts</small></div>
      <div>{row["ended"]:,}<small>sources ended</small></div>
      <div>{stats["reusedBuffers"]/row["starts"]:.1%}<small>buffers reused</small></div>
      <div>{stats["misses"]}<small>missed refills</small></div></div>
      <div class="scope"><svg viewBox="0 0 90 1600" preserveAspectRatio="none" role="img"
        aria-label="Minimum lead by scheduled second. Lowest value {row['minLeadMs']:.1f} milliseconds.">
        <path d="{chart}" fill="none" stroke="currentColor" stroke-width=".68" transform="translate(0 1600) scale(1 -1)"/>
      </svg><span>1.6 s<br>0.8 s<br>0.0 s</span></div>
      <div class="axis"><span>0 s</span><span>30 s</span><span>60 s</span><span>90 s</span></div>
      <p>Deck {leader} led through {row["switches"]} stem changes. The shortest lead was {row["minLeadMs"]:.1f} ms.
      All {row["visualChecks"]} visual checks matched the playing parts. The queue emptied on pause.</p>
    </article>'''

mix = data('mix')
memory = data('memory',False)
before = data('deadlines-baseline',False)
after = data('deadlines')
cancel = data('churn-baseline',False)
assert before['playerSHA256']==cancel['playerSHA256']==mix['referenceSHA256']
wasm = hashlib.sha256((root/'dist/mleko.wasm').read_bytes()).hexdigest()
assert memory['current']['wasmSHA256']==memory['baseline']['wasmSHA256']==wasm
assert memory['allFourWavsIdentical'] and memory['allEnvelopesIdentical']
assert memory['savedPCMPercent']==20 and memory['seconds']==180
assert set(mix['parity'])=={'adaptive','fixed'} and all(v['peakSampleError']<1e-6 for v in mix['parity'].values())
assert after['injectedMs']>=195 and after['stallMs']>=600
assert data('startup')['elapsedMs']>=310 and data('preprime-startup',False)['gaps']>0
assert data('startup')['gaps']==0 and data('recovery')['expired']['misses']==1
assert after['late']==after['trimmed']==after['running']['misses']==0
assert before['crossfadeMs']<0 and after['crossfadeMs']>0

def cancelled(record):
    return next(s['observedStemBytes'] for s in record['snapshots'] if s['tag']=='cancelled preparation')

pairs = mix['parity'].values()
out = Template('''<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Conductor · Playback measurements</title>
<style>
*{box-sizing:border-box}body{background:#090f1d;color:#faedda;font:15px/1.45 system-ui,sans-serif;margin:0}
main{width:min(940px,93%);margin:auto;padding:24px 0 36px}
header,section,footer{border-bottom:1px solid #303b4e;padding:22px 0}header{display:flex;align-items:center;gap:20px;padding-top:0}
header svg{width:88px}header,small,.axis,.scope span,footer,legend{font:12px/1.4 monospace;letter-spacing:.04em;color:#b8c4d8}
header strong{color:#fc9975;margin-left:auto}h1{font-size:clamp(27px,5vw,42px);margin:18px 0 2px;letter-spacing:-.04em}
h2{font-size:19px;margin:0 0 8px}p{margin:6px 0;color:#bdc9db}fieldset{border:0;margin:0;padding:0;min-width:0}
legend{padding:0;margin-bottom:10px;text-transform:uppercase}input{position:absolute;opacity:0}
label{display:inline-block;font-weight:650;font-size:13px;padding:9px 16px;border-radius:6px;border:1px solid #48526a;
color:#d3deeb;background:linear-gradient(#303b51,#172034);box-shadow:0 3px #010712;cursor:pointer}
label:before{content:'';display:inline-block;height:7px;width:7px;border-radius:100%;background:#060a11;margin-right:10px}
input:focus-visible+label{outline:2px solid white;outline-offset:3px}
input:checked+label{box-shadow:inset 0 3px 6px #080c15;background:#1d2738;color:var(--ink);transform:translateY(2px)}
input:checked+label:before{background:currentColor;box-shadow:0 0 9px currentColor}
label[for=a],#runA{--ink:#89e4cc}label[for=b],#runB{--ink:#ff98b6}
#a:checked~#runB,#b:checked~#runA{display:none}
.values{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:18px 0 20px;color:var(--ink);font:600 28px/1.2 monospace}
small{display:block;margin-top:2px;letter-spacing:0}.scope{position:relative;margin-left:50px;color:var(--ink);
background:repeating-linear-gradient(#2e3a4b 0 1px,transparent 1px 50%),#0c1525;border-bottom:1px solid #324255}
.scope svg{display:block;width:100%;height:130px}.scope span{position:absolute;left:-49px;top:-32px;line-height:65px;white-space:nowrap}
.axis{display:flex;justify-content:space-between;margin:6px 0 10px 50px}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
td,th{padding:8px 4px;border-bottom:1px solid #263347;text-align:right}th{font-weight:500;color:#b8c4d8}tr>:first-child{text-align:left;width:46%}
tr>:last-child{color:#89e4cc;font-weight:600}table+p{margin-top:15px}footer{overflow-wrap:anywhere;border:0}b{color:#faedda}
@media(max-width:600px){.values{grid-template-columns:1fr 1fr}.values div{font-size:23px}header{gap:10px}header svg{width:64px}
td,th{font-size:13px}tr>:first-child{width:36%}label{padding:10px}p{font-size:14px}main{padding-top:16px}}
</style>
<main><header>$mark <span>CONDUCTOR</span><strong>PHASE 03</strong></header>
<h1>Playback under load</h1>
<p>Two 90-second runs in muted Chromium. Both decks looped with adaptive routing and visuals enabled.
Neither run recorded a gap, trimmed buffer or late start.</p>
<section><fieldset><legend>Minimum scheduling lead per second</legend>
<input id="a" type="radio" name="lead" checked><label for="a">Deck A leads</label>
<input id="b" type="radio" name="lead"><label for="b">Deck B leads</label>
$a $b
</fieldset><small>Higher bars mean more time before playback. Source counts include queued audio beyond 90 seconds.</small></section>
<section><h2>Compared with the approved selector build</h2>
<table><thead><tr><th>Test</th><th>Selector</th><th>Phase 3</th></tr></thead><tbody>
<tr><td>Retune with 195 ms delay</td><td>$gap ms gap</td><td>$fade ms overlap</td></tr>
<tr><td>Late starts during edits</td><td>$late</td><td>0</td></tr>
<tr><td>PCM for 3 min of stereo</td><td>$old MB</td><td>$new MB</td></tr>
<tr><td>Extra stems after cancelling</td><td>$left MB</td><td>$right MB</td></tr>
</tbody></table>
<p><b>Signal check.</b> Adaptive and fixed mixes matched the reference clock and pitch at $rows points.
The largest difference across $samples channel samples was $peak of full scale. The four individual WAV exports matched byte for byte.</p>
<p><b>Memory.</b> Retaining three stereo stems and deriving harmony saves 20% of source and stem storage at 48 kHz.
The cancellation test used two eight-second tracks. These figures exclude temporary decoding, export buffers and browser overhead.</p></section>
<section><h2>Where the queue runs out</h2>
<p>A 310 ms stall just after Play reproduced an early gap during development. Filling the queue immediately prevented it on retest.
A separate 600 ms stall during playback also passed. With refills suspended for 2.1 seconds, the 1.4-second live queue ran dry once.
Both decks resumed together at the held musical position.</p>
<p>These checks measure browser scheduling and rendered samples. Physical audio latency, device dropouts and listening quality remain unverified.</p></section>
<footer>CHROMIUM $version · PLAYER SHA-256 $digest</footer></main></html>
''').substitute(mark=(root/'assets/wordmark.svg').read_text(), a=run('A'), b=run('B'),
        gap=round(-before['crossfadeMs'],1), fade=round(after['crossfadeMs'],1),late=before['late'],
        old=memory['baseline']['memory']['pcmBytes']/1e6,new=memory['current']['memory']['pcmBytes']/1e6,
        left=cancelled(cancel)/1e6,right=cancelled(data('churn'))/1e6,rows=f'{sum(x["matchedClockRows"] for x in pairs):,}',
        samples=f'{sum(x["compared"] for x in pairs):,}', peak=f'{max(x["peakSampleError"] for x in pairs):.3g}',
        version=after['chromium'],digest=digest)
(evidence/'ConductorRealtime.html').write_text(out)
