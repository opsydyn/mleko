// Render only the controlled test mixture. The separator receives the mix
// without access to the individual references used for measurement.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {makeEngine} from '../src/engine.mjs';
import {probes,roles,quality,rate} from './stems-probes.mjs';

const root=new URL('../',import.meta.url);
const read=path=>readFileSync(new URL(path,root));
const write=(path,body)=>writeFileSync(new URL(path,root),body);
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const data={rate},audio=[],planes=new Map();
const formats=['stereo','mono'];
function encode(x){
  const bytes=Buffer.allocUnsafe(x.length*4);
  for(let i=0;i<x.length;i++){
    assert(Number.isFinite(x[i]));
    bytes.writeFloatLE(x[i],i*4);
  }
  const encoded=bytes.toString('base64');
  // Store identical left, right and mono references only once.
  if(!planes.has(encoded))planes.set(encoded,planes.size);
  return planes.get(encoded);
}
for(const format of formats){
  const mono=format==='mono';
  const fixture=probes({mono}),{buffer,sources}=fixture;
  const {parts}=await engine.splitDeck(0,buffer);
  assert.equal(parts.length,4);
  data.frames??=buffer.length;
  assert.equal(data.frames,buffer.length);
  const measures=quality(fixture,parts);
  assert.deepEqual(measures.roles.map(r=>r.name),roles);
  assert(measures.peakError<1e-6);
  data[format]=measures;
  // Preserve unscaled 32-bit samples. The mono case has one channel.
  const mix={left:buffer.getChannelData(0),right:buffer.getChannelData(mono?0:1)};
  for(const {left,right} of [mix,...sources,...parts]){
    audio.push(mono?[encode(left)]:[encode(left),encode(right)]);
  }
}
const json=x=>JSON.stringify(x).replaceAll('<','\\u003c');
const modes=['Mix','Reference','Estimate','Error'];
const titles=['Vocals','Drums','Bass','Harmony'];
const accents=['#e7aaff','#ffb170','#7debd0','#8cbffe'];
function client(data,audio,encoded){
  const $=id=>document.getElementById(id);
  const set=(id,txt)=>$(id).textContent=txt;
  const press=(id,on)=>$(id).setAttribute('aria-pressed',String(on));
  const dur=data.frames/data.rate;
  const buffers=audio.map(channels=>{
    const buf=new AudioBuffer({sampleRate:data.rate,length:data.frames,numberOfChannels:channels.length});
    channels.forEach((index,ch)=>{
      const s=atob(encoded[index]),u=new Uint8Array(s.length);
      for(let j=0;j<s.length;j++)u[j]=s.charCodeAt(j);
      const pcm=new DataView(u.buffer),out=buf.getChannelData(ch);
      for(let j=0;j<out.length;j++)out[j]=pcm.getFloat32(j*4,true);
    });
    return buf;
  });
  // Taper only the listening path. Keep the source samples intact for
  // measurement and waveform display, even at discontinuous loop points.
  const taper=new AudioBuffer({sampleRate:data.rate,length:data.frames,numberOfChannels:1});
  const envelope=taper.getChannelData(0),fade=Math.round(.005*data.rate);
  envelope.fill(1);
  for(let i=0;i<fade;i++)
    envelope[i]=envelope[data.frames-1-i]=.5-.5*Math.cos(Math.PI*i/fade);
  const hints=[
    'A centred, vowel-like signal. Listen for other steady tones leaking into its harmonics.',
    'Five short bursts of noise and low sweeps. Listen for missing attacks or a lingering tone.',
    'A steady 56 Hz sine. Listen for low drum hits appearing in the bass estimate.',
    'Three sustained tones. Listen for losses of detail and traces of the vowel.'
  ];
  let ctx,master,voice,raf,offset=0,loop=true,mode=2,role=0,mono=false;
  const base=()=>mono?9:0;
  const ref=()=>base()+1+role;
  const est=()=>base()+5+role;
  function weight(j){
    if(mode===0)return Number(j===base());
    if(mode===1)return Number(j===ref());
    if(mode===2)return Number(j===est());
    return Number(j===est())-Number(j===ref());
  }
  function position(){
    if(!voice)return offset;
    const t=Math.max(0,ctx.currentTime-voice.started);
    return loop?t%dur:Math.min(dur,t);
  }
  function cursor(){
    const t=position();
    $('waves').style.setProperty('--cursor',(100*t/dur)+'%');
    $('seek').value=t;
    $('seek').setAttribute('aria-valuetext',t.toFixed(2)+' seconds');
    set('time',t.toFixed(2)+' / '+dur.toFixed(2)+' s');
    if(voice)raf=requestAnimationFrame(cursor);
  }
  function stop(){
    cancelAnimationFrame(raf);
    if(!voice)return;
    offset=position();
    const now=ctx.currentTime;
    voice.gate.gain.setTargetAtTime(0,now,.003);
    for(const s of voice.sources)s.stop(now+.025);
    voice=null;
    set('action','Play');
    press('play',false);
    cursor();
  }
  function play(){
    if(!ctx){
      ctx=new AudioContext();
      master=ctx.createGain();
      master.gain.value=Number($('volume').value);
      master.connect(ctx.destination);
    }
    ctx.resume().catch(e=>{stop();set('hint',e.message);});
    if(offset>=dur)offset=0;
    const gate=ctx.createGain();
    gate.gain.value=0;
    const edge=ctx.createGain(),control=ctx.createBufferSource();
    edge.gain.value=0;
    control.buffer=taper;
    control.loop=loop;
    control.connect(edge.gain);
    gate.connect(edge).connect(master);
    // One group of sample-aligned sources stays running across every
    // comparison, including changes of role, error signal and channel mode.
    const levels=[];
    const sources=buffers.map((buffer,j)=>{
      const s=ctx.createBufferSource(),level=ctx.createGain();
      s.buffer=buffer;
      s.loop=loop;
      level.gain.value=weight(j);
      levels.push(level);
      s.connect(level).connect(gate);
      return s;
    });
    sources.push(control);
    const when=ctx.currentTime+.015;
    gate.gain.setTargetAtTime(1,when,.003);
    voice={gate,levels,sources,started:when-offset};
    sources[0].onended=()=>{
      gate.disconnect();control.disconnect();edge.disconnect();
      if(voice?.sources===sources){
        cancelAnimationFrame(raf);
        voice=null;offset=0;
        set('action','Play');press('play',false);cursor();
      }
    };
    for(const s of sources)s.start(when,offset);
    set('action','Pause');
    press('play',true);
    cursor();
  }
  function draw(){
    const planes=idx=>{
      const b=buffers[idx];
      return [b.getChannelData(0),b.getChannelData(b.numberOfChannels-1)];
    };
    const a=planes(ref()),b=planes(est());
    const signals=[planes(base()),a,b,b.map((v,j)=>v.map((s,i)=>s-a[j][i]))];
    // Fixed scale across all rows, both channels and all role selections.
    signals.forEach(([l,r],k)=>{
      const canvas=$('wave'+k),pen=canvas.getContext('2d');
      const w=canvas.width=Math.max(1,Math.round(canvas.clientWidth*devicePixelRatio));
      const h=canvas.height=Math.max(1,Math.round(canvas.clientHeight*devicePixelRatio));
      const step=Math.max(1,Math.round(3*devicePixelRatio));
      pen.fillStyle=getComputedStyle(canvas).color;
      for(let x=0;x<w;x+=step){
        let peak=0;
        const to=Math.min(l.length,Math.floor((x+step)*l.length/w));
        for(let i=Math.floor(x*l.length/w);i<to;i++)peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]));
        const bar=Math.max(1,Math.round(h*Math.min(1,peak*1.8)));
        pen.fillRect(x,(h-bar)/2,Math.ceil(step*.58),bar);
      }
    });
  }
  function choose(nextMode,nextRole=role,nextMono=mono){
    const repaint=nextRole!==role||mono!==nextMono;
    mode=nextMode;role=nextRole;mono=nextMono;
    if(voice){
      const now=ctx.currentTime;
      voice.levels.forEach((level,i)=>level.gain.setTargetAtTime(weight(i),now,.006));
    }
    press('stereo',!mono);press('mono',mono);
    for(let j=0;j<4;j++){
      press('role'+j,j===role);press('mode'+j,j===mode);
      $('wave'+j).classList.toggle('selected',j===mode);
      $('row'+j).classList.toggle('selected',j===role);
    }
    document.documentElement.style.setProperty('--accent',getComputedStyle($('role'+role)).getPropertyValue('--tone'));
    set('hint',hints[role]);
    const measurements=data[mono?'mono':'stereo'];
    const fmt=x=>x.toFixed(1).replace('-','−');
    set('peak',measurements.peakError.toExponential(2).replace('e-','e−'));
    set('level',fmt(measurements.roles[role].outputDb)+' dB');
    set('title',measurements.roles[role].name+' · '+(mono?'mono':'stereo'));
    measurements.roles.forEach((r,i)=>{
      set('input'+i,fmt(r.inputDb));
      set('output'+i,fmt(r.outputDb));
      set('change'+i,(r.improvementDb>0?'+':'')+fmt(r.improvementDb));
    });
    if(repaint)draw();
  }
  for(let i=0;i<4;i++){
    $('role'+i).onclick=()=>choose(mode,i);
    $('mode'+i).onclick=()=>choose(i);
    $('read'+i).onclick=()=>choose(2,i);
  }
  $('mono').onclick=()=>choose(mode,role,true);
  $('stereo').onclick=()=>choose(mode,role,false);
  $('play').onclick=()=>voice?stop():play();
  $('loop').onclick=()=>{
    const t=position();
    loop=!loop;press('loop',loop);
    if(voice){
      voice.started=ctx.currentTime-t;
      for(const s of voice.sources)s.loop=loop;
    }
  };
  $('seek').max=dur;
  $('seek').oninput=()=>{
    const t=Number($('seek').value),playing=!!voice;
    stop();offset=t;
    if(playing)play();else cursor();
  };
  $('volume').oninput=()=>master?.gain.setTargetAtTime(Number($('volume').value),ctx.currentTime,.006);
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey)return;
    if(/^[1-4]$/.test(e.key))choose(Number(e.key)-1);
  });
  $('save').onclick=()=>{
    const a=document.createElement('a');
    a.download='stems-dsp.json';
    a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  choose(mode);cursor();draw();
  new ResizeObserver(draw).observe($('waves'));
}
const html=`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Carbon · Stems listening lab</title>
<style>
:root{color-scheme:dark;--bg:#070d1b;--ink:#fff1df;--label:#b1bfd3;--line:#2a384f;--panel:#0e1729;--accent:#78ddfc;--mono:ui-monospace,"Liberation Mono",Consolas,monospace}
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
#summary{gap:36px;justify-content:flex-end}
#level{color:var(--accent)}
#player{border-block:1px solid var(--line);padding:20px 0 24px}
#roles,#formats{gap:7px}
#roles button{color:var(--tone);gap:9px}
#roles button:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
#roles button[aria-pressed=true]{background:var(--tone);color:var(--bg);border-color:var(--tone)}
#formats button{padding:8px 14px;font-size:13px;color:var(--label)}
#formats button[aria-pressed=true],#loop[aria-pressed=true]{background:#25334b;color:var(--ink)}
#hint{margin-top:13px;font-size:15px}
#scope{display:grid;grid-template-columns:154px minmax(0,1fr);gap:18px;margin:12px 0 16px}
#switch,#waves{position:relative;display:grid;grid-template-rows:repeat(4,48px);gap:5px;align-items:center}
#switch button{color:var(--label);gap:10px;padding:7px 12px;justify-content:start}
#switch span{font:13px/24px var(--mono);border:1px solid currentColor;border-radius:50%;width:26px}
#switch button[aria-pressed=true]{background:var(--accent);color:var(--bg);border-color:var(--accent)}
canvas{display:block;width:100%;height:100%;background:var(--panel);border-radius:6px;color:#b2bfd4;opacity:.69}
canvas.selected{color:var(--accent);opacity:1}
#waves:before{content:"";position:absolute;inset:0 auto 0 0;width:var(--cursor);border-right:2px solid var(--ink);background:#ffffff0a;z-index:1;pointer-events:none}
#seek{position:absolute;inset:0;margin:0;height:100%;width:100%;opacity:0;z-index:2}
#waves:focus-within{outline:2px solid var(--accent);outline-offset:4px}
#play{background:var(--ink);border-color:transparent;color:var(--bg);justify-content:center;min-width:112px;font-size:16px;gap:8px}
#play svg{fill:currentColor;stroke:none}
#play[aria-pressed=true] .start,#play[aria-pressed=false] .stop{display:none}
#loop{font-weight:400;gap:8px}
#time{font:13px var(--mono);color:var(--label)}
#volume{accent-color:var(--ink);width:118px}
#panels{display:grid;grid-template-columns:1.2fr 1fr;gap:6%;padding:24px 0}
#panels p,details p{font-size:14px;margin-top:10px}
#panels strong,details strong{color:var(--ink);font-weight:500}
table{width:100%;border-collapse:collapse;text-align:right;margin-top:15px}
thead th{padding-bottom:8px}
th:first-child{text-align:left}
td{font:14px/1.4 var(--mono)}
tbody tr{border-top:1px solid var(--line)}
tbody button{border:none;padding:8px 1px;font:14px Arial;color:var(--tone)}
tbody tr.selected{background:linear-gradient(90deg,transparent,#ffffff07,transparent)}
tbody tr.selected td:nth-child(3){color:var(--accent)}
tbody button:before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:currentColor}
details{border-block:1px solid var(--line);padding:14px 0}
details p{max-width:90ch}
summary{font-weight:600}
footer{margin-top:18px;flex-wrap:wrap;gap:8px}
@media(max-width:920px){
 #intro{grid-template-columns:1fr 1.1fr;gap:18px}
 #summary{gap:24px}
 #panels{grid-template-columns:1fr;gap:22px}
}
@media(max-width:760px){
 #intro{grid-template-columns:1fr;gap:14px;padding:22px 0}
 #intro p{max-width:none}
 #summary{justify-content:start}
 #summary .label{font-size:10px}
 #setup{flex-direction:column;gap:10px;align-items:start}
 header .group svg{width:72px}
 header .label{padding-left:10px}
 #volume{width:74px}
}
@media(max-width:550px){
 body{font-size:14px;padding-inline:4%}
 header{height:54px}
 header .label{font-size:10px}
 #save{font-size:12px;gap:5px;padding:8px 0}
 #summary{gap:5%;justify-content:space-between}
 #summary>div{font-size:clamp(19px,5.4vw,24px)}
 #summary .label{font-size:9px;letter-spacing:.04em}
 #roles{width:100%;gap:4px}
 #roles button{padding:11px 0;justify-content:center;flex:1;font-size:12px}
 #roles button:before{display:none}
 #formats button{padding:7px 13px;font-size:12px}
 #hint{font-size:13px;min-height:3em}
 #scope{grid-template-columns:104px minmax(0,1fr);gap:9px}
 #switch button{padding:7px 5px;gap:5px;font-size:12px}
 #switch span{line-height:20px;width:22px;font-size:11px}
 #transport{flex-wrap:wrap}
 #transport .group{gap:6px}
 #transport button{font-size:14px;padding:10px;min-width:0;gap:6px}
 #time{font-size:11px}
 #volume{width:94px}
 td,tbody button{font-size:12px}
 thead th{font-size:10px;letter-spacing:.03em}
}
</style>
<header>
  <div class="group">${read('assets/wordmark.svg')}<span class="label">Carbon</span></div>
  <button id="save"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>Measurements</button>
</header>
<main>
  <section id="intro">
    <div>
      <h1>Stems</h1>
      <p>Pick a part and press Play. Use keys 1–4 to compare the synthetic mix, the original part and what Carbon recovered.</p>
    </div>
    <div id="summary">
      <div><span class="label" id="title"></span><span id="level"></span></div>
      <div><span class="label">Peak sum error · FS</span><span id="peak"></span></div>
    </div>
  </section>
  <section id="player" aria-label="Separation listening lab">
    <div id="setup" class="row">
      <div id="roles" class="group" role="group" aria-label="Stem">
        ${titles.map((t,i)=>`<button style="--tone:${accents[i]}" id="role${i}">${t}</button>`).join('')}
      </div>
      <div id="formats" class="group" role="group" aria-label="Input channels">
        <button id="stereo">Stereo</button><button id="mono">Mono</button>
      </div>
    </div>
    <p id="hint"></p>
    <div id="scope">
      <div id="switch" role="group" aria-label="Listen to">
        ${modes.map((t,i)=>`<button id="mode${i}" aria-keyshortcuts="${i+1}"><span>${i+1}</span>${t}</button>`).join('')}
      </div>
      <div id="waves">
        ${modes.map((_,i)=>`<canvas aria-hidden="true" id="wave${i}"></canvas>`).join('')}
        <input id="seek" type="range" aria-label="Playback position" min="0" step="0.001" value="0">
      </div>
    </div>
    <div id="transport" class="row">
      <div class="group">
        <button id="play" aria-pressed="false"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path class="start" d="M5 2 21 12 5 22Z"/><path class="stop" d="M5 3h5v18H5zM14 3h5v18h-5z"/></svg><span id="action">Play</span></button>
        <button id="loop" aria-pressed="true"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11V8q0-3 3-3h14l-3-3m3 3-3 3M21 13v3q0 3-3 3H4l3-3m-3 3 3 3"/></svg>Loop</button>
        <span id="time"></span>
      </div>
      <label class="label">Volume <input id="volume" type="range" min="0" max="1" step=".01" value=".3"></label>
    </div>
  </section>
  <section id="panels" aria-label="Analysis">
    <div>
      <h2>Separation by part</h2>
      <p>Signal-to-error ratio in dB. Higher means closer to the reference.</p>
      <table aria-label="Signal-to-error ratios">
        <thead><tr><th>Part</th><th>Mix</th><th>Estimate</th><th>Change</th></tr></thead>
        <tbody>${titles.map((t,i)=>`<tr id="row${i}"><th><button style="--tone:${accents[i]}" id="read${i}">${t}</button></th><td id="input${i}"></td><td id="output${i}"></td><td id="change${i}"></td></tr>`).join('')}</tbody>
      </table>
    </div>
    <div>
      <h2>What to listen for</h2>
      <p><strong>Reference</strong> plays the known source alone. <strong>Estimate</strong> plays Carbon’s separated part at the same scale. <strong>Error</strong> subtracts the reference from the estimate. You can hear both leakage from other parts and sounds lost in separation.</p>
      <p>Try <strong>Mono</strong> to hear how the vocal and harmony estimates change without stereo cues. The parts can sum back to the mix with very little error even when individual sounds end up in the wrong part.</p>
    </div>
  </section>
  <details>
    <summary>How the test works</summary>
    <p>Each input combines a synthetic vowel with a 137 Hz fundamental, five noise bursts with low sweeps, a 56 Hz sine and three sustained tones. The stereo test spreads the sustained tones between channels. The mono test places all three at full level in one channel, so their balance also changes. These diagnostic probes do not predict accuracy on real recordings.</p>
    <p>Carbon processes only the mix in Blood/WASM. For each part the table shows 10 × log₁₀ of reference energy divided by error energy, measured over every sample and channel. The first column of readings uses the full mix as the estimate. Change measures the improvement from separation. A value near 0 dB in the Estimate column means error energy is about as large as reference energy.</p>
    <p><strong>Peak sum error</strong> is the largest absolute sample difference between the input and the sum of all four estimates, in units of digital full scale. Carbon assigns the remainder to harmony. This checks reconstruction only. All comparisons use one clock and one volume control, with no loudness matching. A 5 ms fade at each end softens the loop during playback.</p>
  </details>
</main>
<footer><span>Mleko · Carbon · Blood / WASM</span><span>Local playback · Float32 · 48 kHz</span></footer>
<script>(${client.toString()})(${json(data)},${json(audio)},${json([...planes.keys()])})</script>
</html>
`;
mkdirSync(new URL('dist/',root),{recursive:true});
mkdirSync(new URL('evidence/',root),{recursive:true});
write('evidence/stems-dsp.json',JSON.stringify(data,null,2)+'\n');
write('dist/Stems-Report.html',html);
console.log('Stems listening lab',Object.fromEntries(formats.map(f=>[f,data[f].roles.map(v=>[v.name,+v.outputDb.toFixed(2)])])));
