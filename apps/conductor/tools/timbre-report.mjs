// Offline A/B listening report. All readouts and downloadable measurements
// come from the same run as the PCM embedded below.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
const root=new URL('../',import.meta.url);
const read=path=>readFileSync(new URL(path,root));
const data=JSON.parse(read('evidence/timbre-dsp.json'));
const {formants,bass,targets}=data;
const sides=['dry','wet'];
const json=value=>JSON.stringify(value).replaceAll('<','\\u003c');
const fmt=(n,d=1)=>n.toFixed(d).replace('-','−');
const shift=n=>(n>0?'+':'')+fmt(n,Number.isInteger(n)?0:1)+' st';
const label=row=>row.f0+' Hz · '+shift(row.shift);

function loadWav(name) {
  const b=read('evidence/'+name);
  assert.equal(b.toString('ascii',0,4),'RIFF');
  assert.equal(b.toString('ascii',8,12),'WAVE');
  let channels,start,size;
  for(let at=12;at+8<=b.length;){
    const id=b.toString('ascii',at,at+4),len=b.readUInt32LE(at+4);
    at+=8;
    assert(at+len<=b.length,'Invalid WAV chunk in '+name);
    if(id==='fmt '){
      assert.equal(b.readUInt16LE(at),1);
      channels=b.readUInt16LE(at+2);
      assert(channels===1||channels===2);
      assert.equal(b.readUInt32LE(at+4),48000);
      assert.equal(b.readUInt16LE(at+14),16);
    }
    if(id==='data'){start=at;size=len;}
    at+=len+(len&1);
  }
  const frames=size/(2*channels);
  assert(Number.isInteger(frames)&&frames>0,'Invalid PCM length in '+name);
  return {start,frames,channels,wav:b.toString('base64')};
}
const clips=data.clips.map(({dry,wet})=>{
  const pair=[loadWav(dry),loadWav(wet)];
  for(const prop of ['channels','frames'])assert.equal(pair[0][prop],pair[1][prop],'Mismatched WAV '+prop);
  return pair;
});
assert(formants.length&&clips.length&&bass.target>0);
const errors=sides.map(s=>formants.reduce((sum,row)=>sum+row[s+'Error'],0)/formants.length);
const maxError=Math.max(1,...formants.flatMap(row=>[row.dryError,row.wetError]));
const maxBass=Math.max(bass.target,bass.dry,bass.wet);
const pct=n=>fmt(n*100/bass.target)+'%';
function bars(values,scale,format){
  return sides.map((side,i)=>`<td class="${side}"><div class="track"><i style="width:${100*values[i]/scale}%"></i></div><span>${format(values[i])}</span></td>`).join('');
}
const table=formants.map(r=>`<tr><th scope="row">${label(r)}</th>${bars([r.dryError,r.wetError],maxError,n=>fmt(n))}</tr>`).join('');
const readings=formants.map(r=>targets.map((hz,i)=>`<tr><th scope="row">${label(r)}</th><td>${hz}</td><td class="dry">${fmt(r.dry[i])}</td><td class="wet">${fmt(r.wet[i])}</td></tr>`).join('')).join('');
const low=[['Target',bass.target,''],['A · Bypass',bass.dry,'dry'],['B · Timbre',bass.wet,'wet']]
  .map(([title,value,side])=>`<tr class="${side}"><th scope="row">${title}</th><td><div class="track"><i style="width:${100*value/maxBass}%"></i></div>${fmt(value,4)}</td><td>${pct(value)}</td></tr>`).join('');

function client(data,clips){
  const $=id=>document.getElementById(id);
  const clip=$('clip'), play=$('play'), seek=$('seek'), sides=['dry','wet'];
  let ctx,master,voice,buffers,offset=0,wet=false,loop=true,raf;
  const press=(el,value)=>el.setAttribute('aria-pressed',String(value));
  function unpack(info){
    const raw=atob(info.wav), bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    const pcm=new DataView(bytes.buffer,info.start);
    const audio=new AudioBuffer({numberOfChannels:info.channels,length:info.frames,sampleRate:48000});
    for(let ch=0;ch<info.channels;ch++){
      const out=audio.getChannelData(ch);
      for(let i=0;i<out.length;i++)out[i]=pcm.getInt16((i*info.channels+ch)*2,true)/32768;
    }
    return audio;
  }

  // Draw one peak per column using both channels. Both rows share full scale.
  function draw(){
    buffers.forEach((audio,i)=>{
      const canvas=$(sides[i]+'Wave');
      const width=canvas.width=Math.max(1,Math.round(canvas.clientWidth*devicePixelRatio));
      const height=canvas.height=Math.max(1,Math.round(canvas.clientHeight*devicePixelRatio));
      const pen=canvas.getContext('2d');
      const l=audio.getChannelData(0),r=audio.getChannelData(audio.numberOfChannels-1);
      pen.fillStyle=getComputedStyle(canvas).color;
      const step=Math.max(1,Math.round(devicePixelRatio*2.8));
      for(let x=0;x<width;x+=step){
        let peak=0;
        const end=Math.min(l.length,Math.floor((x+step)*l.length/width));
        for(let j=Math.floor(x*l.length/width);j<end;j++)
          peak=Math.max(peak,Math.abs(l[j]),Math.abs(r[j]));
        const bar=Math.max(1,Math.round(height*peak));
        pen.fillRect(x,(height-bar)/2,Math.ceil(step*.58),bar);
      }
    });
  }
  function position(){
    if(!voice)return offset;
    const elapsed=Math.max(0,ctx.currentTime-voice.start);
    return loop?elapsed%buffers[0].duration:Math.min(buffers[0].duration,elapsed);
  }
  function cursor(){
    const t=position(), duration=buffers[0].duration;
    $('waves').style.setProperty('--head',(100*t/duration)+'%');
    $('time').textContent=t.toFixed(2)+' / '+duration.toFixed(2)+' s';
    seek.value=t;
    seek.setAttribute('aria-valuetext',t.toFixed(2)+' seconds');
    if(voice)raf=requestAnimationFrame(cursor);
  }
  function stop(){
    cancelAnimationFrame(raf);
    if(!voice)return;
    offset=position();
    const now=ctx.currentTime;
    voice.gate.gain.cancelScheduledValues(now);
    voice.gate.gain.setTargetAtTime(0,now,.003);
    for(const s of voice.sources)s.stop(now+.02);
    voice=null;
    press(play,false);
    $('action').textContent='Play';
    cursor();
  }
  function start(){
    if(!ctx){
      ctx=new AudioContext();
      master=ctx.createGain();
      master.gain.value=Number($('volume').value);
      master.connect(ctx.destination);
    }
    ctx.resume().catch(err=>{stop();$('detail').textContent=err.message;});
    if(offset>=buffers[0].duration)offset=0;
    const when=ctx.currentTime+.008;
    const gate=ctx.createGain();
    gate.gain.value=0;
    gate.gain.setTargetAtTime(1,when,.003);
    gate.connect(master);
    const levels=[];
    const sources=buffers.map((buffer,i)=>{
      const src=ctx.createBufferSource(),level=ctx.createGain();
      src.buffer=buffer;
      src.loop=loop;
      level.gain.value=Number(i===Number(wet));
      levels.push(level);
      src.connect(level).connect(gate);
      return src;
    });
    voice={sources,gate,levels,start:when-offset};
    sources[0].onended=()=>{
      gate.disconnect();
      if(voice?.sources===sources){stop();offset=0;cursor();}
    };
    for(const s of sources)s.start(when,offset);
    press(play,true);
    $('action').textContent='Pause';
    cursor();
  }
  function pick(){
    const playing=!!voice;
    stop();
    const idx=clip.selectedIndex;
    buffers=clips[idx].map(unpack);
    $('detail').textContent=data.clips[idx].detail;
    offset=0;
    seek.max=buffers[0].duration;
    draw();
    if(playing)start();else cursor();
  }
  function select(b){
    wet=b;
    press($('dry'),!b);
    press($('wet'),b);
    $('player').dataset.active=b?'wet':'dry';
    // The two sources run together. Complementary ramps preserve unity gain
    // for identical material, including closely spaced A/B switches.
    if(voice){
      const now=ctx.currentTime;
      voice.levels.forEach((g,i)=>g.gain.setTargetAtTime(Number(i===Number(b)),now,.006));
    }
  }
  data.clips.forEach((row,i)=>clip.add(new Option(row.name,String(i))));
  clip.onchange=pick;
  play.onclick=()=>voice?stop():start();
  $('dry').onclick=()=>select(false);
  $('wet').onclick=()=>select(true);
  $('loop').onclick=()=>{
    const t=position();
    loop=!loop;
    press($('loop'),loop);
    if(voice){
      voice.start=ctx.currentTime-t;
      for(const s of voice.sources)s.loop=loop;
    }
  };
  seek.oninput=()=>{
    const t=Number(seek.value),playing=!!voice;
    stop();
    offset=t;
    if(playing)start();else cursor();
  };
  $('volume').oninput=e=>{
    if(master)master.gain.setTargetAtTime(Number(e.target.value),ctx.currentTime,.006);
  };
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.target===clip)return;
    if(e.key.toLowerCase()==='a'||e.key.toLowerCase()==='b')select(e.key.toLowerCase()==='b');
  });
  $('save').onclick=()=>{
    const link=document.createElement('a');
    link.download='timbre-dsp.json';
    link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  pick();
  new ResizeObserver(draw).observe($('waves'));
}

const html=`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Carbon · Timbre listening room</title>
<style>
:root{color-scheme:dark;--bg:#070d1b;--ink:#fff1df;--label:#b1bfd3;--line:#2a384f;--panel:#0e1729;--dry:#ff9a74;--wet:#8deacb;--mono:ui-monospace,"Liberation Mono",Consolas,monospace}
*{box-sizing:border-box}
body{margin:auto;max-width:1296px;padding:0 5% 32px;background:var(--bg);color:var(--ink);font:16px/1.5 Arial,sans-serif;font-variant-numeric:tabular-nums}
h1,h2,p{margin:0}
h1{font-size:clamp(48px,5.4vw,76px);letter-spacing:-.065em;line-height:1}
h2{font-size:26px;font-weight:500;letter-spacing:-.04em;line-height:1.22}
p{color:var(--label)}
button,select,input,summary{color:inherit;cursor:pointer}
button,select{background:none;font:600 14px Arial;border:1px solid #3e4e68;border-radius:24px;padding:11px 16px}
button:hover,select:hover{background:#1d2a40}
select{background-color:var(--panel);max-width:100%}
:focus-visible{outline:2px solid #75ddf6;outline-offset:4px}
.row,.group,header,footer,button,label{display:flex;align-items:center;gap:12px}
.row,header,footer{justify-content:space-between}
.label,thead th,footer{font:11px/1.45 var(--mono);text-transform:uppercase;letter-spacing:.08em;color:var(--label)}
.dry{color:var(--dry)}.wet{color:var(--wet)}
header{height:68px;border-bottom:1px solid var(--line)}
header .group svg{width:96px}
header .label{border-left:1px solid #47556d;padding-left:15px}
#save{color:var(--label);font-weight:400;border:none;padding-inline:8px}
#save:hover{color:var(--ink)}
svg.icon{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
#intro{display:grid;grid-template-columns:1.1fr 1fr;gap:38px;padding:28px 0;align-items:center}
#intro p{margin-top:10px;max-width:42ch}
#summary{display:flex;gap:6%;justify-content:space-between}
#summary>div{white-space:nowrap;font-size:clamp(22px,2.34vw,33px);line-height:1.24;letter-spacing:-.05em}
#summary .label{display:block;margin-bottom:6px}
#summary b{font-size:.6em;vertical-align:12%;color:var(--label)}
#player{border-block:1px solid var(--line);padding:20px 0 24px}
#detail{font-size:15px}
#scope{display:grid;grid-template-columns:128px minmax(0,1fr);gap:18px;margin:17px 0 14px}
#switch{display:grid;gap:10px;align-content:center}
#switch button{gap:10px;justify-content:start;padding:7px 12px;font-size:15px}
#switch span{font:14px var(--mono);border:1px solid;border-radius:100%;line-height:26px;width:28px}
#dry[aria-pressed=true]{background:var(--dry);border-color:var(--dry);color:var(--bg)}
#wet[aria-pressed=true]{background:var(--wet);border-color:var(--wet);color:var(--bg)}
#waves{position:relative}
canvas{display:block;width:100%;height:60px;background:var(--panel);border-radius:6px;padding-block:2px}
#dryWave{margin-bottom:5px}
[data-active=dry] #wetWave,[data-active=wet] #dryWave{opacity:.52}
#waves:before{content:"";position:absolute;inset:0 auto 0 0;width:var(--head);border-right:2px solid var(--ink);background:#ffffff0a;z-index:1;pointer-events:none}
#seek{position:absolute;inset:0;margin:0;height:100%;width:100%;opacity:0;z-index:2}
#waves:focus-within{outline:2px solid #75ddf6;outline-offset:4px}
#play{background:var(--ink);border-color:transparent;color:var(--bg);justify-content:center;min-width:115px;font-size:16px;gap:8px}
#play svg{fill:currentColor;stroke:none}
#play[aria-pressed=true] .start,#play[aria-pressed=false] .stop{display:none}
#loop{font-weight:400;gap:8px}
#loop[aria-pressed=true]{background:#23344b}
#time{font:13px var(--mono);color:var(--label)}
#volume{accent-color:var(--ink);width:118px}
#panels{display:grid;grid-template-columns:1.15fr 1fr;gap:5%;padding:25px 0}
#panels p,details p{font-size:14px;margin:7px 0 14px}
table{width:100%;border-collapse:collapse;text-align:right}
th,td{padding:7px 0}
th:first-child{text-align:left}
td{font:14px/1.4 var(--mono)}
tbody th{font:14px Arial}
tbody tr{border-top:1px solid var(--line)}
.track{display:inline-block;vertical-align:3px;height:5px;background:#1e2b40;border-radius:3px;width:calc(100% - 72px);margin-right:10px}
.track i{height:100%;display:block;background:currentColor;border-radius:inherit}
#formants{table-layout:fixed}
#formants td span{display:inline-block;min-width:5ch}
#formants th:first-child{width:29%}
#bass th:nth-child(2){width:52%}
details{border-block:1px solid var(--line);padding:16px 0}
details p{max-width:90ch}
summary{font-weight:600}
footer{margin-top:18px;flex-wrap:wrap;gap:8px}
@media(max-width:960px){
 #intro{grid-template-columns:1fr 1.3fr;gap:24px}
 #panels{grid-template-columns:1fr;gap:24px}
 #detail{max-width:49%}
}
@media(max-width:760px){
 #intro{grid-template-columns:1fr;gap:14px;padding:22px 0}
 #intro p{max-width:none}
 #summary{justify-content:start}
 #summary .label{font-size:10px}
 #setup{flex-direction:column;align-items:start;gap:7px}
 #detail{max-width:none}
 #clip{width:100%}
 header .group svg{width:72px}
 header .label{padding-left:10px}
 #volume{width:74px}
}
@media(max-width:550px){
 body{font-size:14px;padding-inline:4%}
 header{height:54px}
 header .label{font-size:10px}
 #save{font-size:12px;gap:5px;padding:8px}
 #summary{gap:4%;justify-content:space-between}
 #summary>div{font-size:clamp(16px,5.3vw,24px)}
 #summary .label{font-size:9px;letter-spacing:.04em}
 #scope{grid-template-columns:93px minmax(0,1fr);gap:9px}
 #switch button{padding:6px;gap:5px;font-size:13px}
 #switch span{line-height:20px;width:22px;font-size:12px}
 canvas{height:48px}
 #transport{flex-wrap:wrap}
 #transport .group{gap:6px}
 #transport button{font-size:14px;padding:10px;min-width:0;gap:6px}
 #time{font-size:11px}
 #volume{width:94px}
 #formants th:first-child{width:32%}
 td,tbody th{font-size:12px}
 thead th{font-size:10px;letter-spacing:.03em}
 .track{width:calc(100% - 48px);margin-right:4px}
 #bass th:nth-child(2){width:45%}
}
</style>
<header>
  <div class="group">${read('assets/wordmark.svg')}<span class="label">Carbon</span></div>
  <button id="save"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>Measurements</button>
</header>
<main>
  <section id="intro">
    <div>
      <h1>Timbre</h1>
      <p>Play a test tone. Press A or B to hear the same pitch shift with Timbre off and on.</p>
    </div>
    <div id="summary">
      <div><span class="label">Mean drift · Hz</span><span class="dry">${fmt(errors[0])}</span> <b>→</b> <span class="wet">${fmt(errors[1])}</span></div>
      <div><span class="label">Bass · % of target</span><span class="dry">${pct(bass.dry)}</span> <b>→</b> <span class="wet">${pct(bass.wet)}</span></div>
    </div>
  </section>
  <section id="player" data-active="dry" aria-label="A/B listening">
    <div class="row" id="setup">
      <select id="clip" aria-label="Test signal"></select>
      <p id="detail"></p>
    </div>
    <div id="scope">
      <div id="switch" role="group" aria-label="Listen to A or B">
        <button class="dry" id="dry" aria-pressed="true" aria-keyshortcuts="A"><span>A</span> Bypass</button>
        <button class="wet" id="wet" aria-pressed="false" aria-keyshortcuts="B"><span>B</span> Timbre</button>
      </div>
      <div id="waves">
        <canvas id="dryWave" class="dry" aria-hidden="true"></canvas>
        <canvas id="wetWave" class="wet" aria-hidden="true"></canvas>
        <input id="seek" type="range" aria-label="Playback position" min="0" step="0.001" value="0">
      </div>
    </div>
    <div id="transport" class="row">
      <div class="group">
        <button id="play" aria-pressed="false"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path class="start" d="M5 2 21 12 5 22Z"/><path class="stop" d="M5 3h5v18H5zM14 3h5v18h-5z"/></svg><span id="action">Play</span></button>
        <button id="loop" aria-pressed="true"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11V8q0-3 3-3h14l-3-3m3 3-3 3m4 5v3q0 3-3 3H4l3-3m-3 3 3 3"/></svg>Loop</button>
        <span id="time"></span>
      </div>
      <label class="label">Volume <input id="volume" type="range" min="0" max="1" step=".01" value=".4"></label>
    </div>
  </section>
  <section id="panels" aria-label="Measurements for all probes">
    <div>
      <h2>Formant drift</h2>
      <p>Average distance from the three original resonances in each vowel test. Smaller values mean less drift.</p>
      <table id="formants" aria-label="Mean absolute error in hertz by fundamental and shift">
        <thead><tr><th>Input · shift</th><th class="dry">A · Hz</th><th class="wet">B · Hz</th></tr></thead>
        <tbody>${table}</tbody>
      </table>
    </div>
    <div>
      <h2>Bass response</h2>
      <p>The ${bass.hz} Hz bass probe moves by ${shift(bass.shift)}. A reading of 100% means the shifted tone holds its reference amplitude.</p>
      <table id="bass" aria-label="Coherent bass amplitude">
        <thead><tr><th>Signal</th><th>Amplitude</th><th>Of target</th></tr></thead>
        <tbody>${low}</tbody>
      </table>
    </div>
  </section>
  <details>
    <summary>How the probes were measured</summary>
    <p>Each pair uses the same synthetic signal and transposition. A runs the pitch shifter with Timbre bypassed. B enables Timbre. The two 48 kHz PCM renders start together and the A and B keys crossfade between them. A single volume control scales both outputs.</p>
    <p>The vowel probes have fixed resonances at ${targets.join(', ')} Hz. After a 160 ms warmup, we average harmonic power over 80 ms Hann windows in three bands (350–1050, 1050–2180 and 2180–4450 Hz). Each band’s spectral centroid estimates where the resonance landed among the shifted harmonics. The table shows these centroids in hertz. Each drift score averages the absolute differences from the targets. The summary averages all probe scores.</p>
    <table id="centroids" aria-label="Vowel centroids in hertz">
      <thead><tr><th>Input · shift</th><th>Target</th><th class="dry">A · Hz</th><th class="wet">B · Hz</th></tr></thead>
      <tbody>${readings}</tbody>
    </table>
    <p>The bass reading measures the coherent peak amplitude at the expected shifted frequency (${fmt(bass.hz*2**(bass.shift/12),2)} Hz). It isolates the tone from other frequencies. These controlled signals test specific processing effects. They cannot predict how every voice or full mix will sound.</p>
  </details>
</main>
<footer><span>Mleko · Carbon · Blood / WASM</span><span>Local playback · PCM16 · 48 kHz</span></footer>
<script>(${client.toString()})(${json(data)},${json(clips)})</script>
</html>
`;
mkdirSync(new URL('dist/',root),{recursive:true});
writeFileSync(new URL('dist/Timbre-Report.html',root),html);
