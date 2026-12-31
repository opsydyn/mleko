import {readFileSync, writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const load=name=>JSON.parse(readFileSync('evidence/echo-'+name+'.json'));
const {match:m,portable,hits,portableUnchanged}=load('gestures');
const {cases}=load('audio');
const {alignment:a}=m;
const {outputs:o}=m.evolution;
assert(portableUnchanged && hits.length===2 && cases.length===9);
assert(Math.abs(cases.find(c=>c.name==='combined').m.start-m.start)<0.02);
const img=name=>'data:image/png;base64,'+readFileSync('evidence/Echo'+name+'.png').toString('base64');
const pictures=['Original','Return','Takes','Rules','Source','Phone'];
const images=Object.fromEntries(pictures.map(name=>[name,img(name)]));
const fixed=(x,n=2)=>x.toFixed(n);
const pairs=['Original','Return'].map((name,i)=>{
  const start=i?m.start:m.sourceStart, end=i?m.end:m.sourceEnd;
  const keys=(i?hits:portable.events).map(e=>e.key);
  return `<section><h2>${name}<span>${fixed(start)} – ${fixed(end)} s</span></h2>
    <div class="crop"><img src="${images[name]}" alt="${name} at the midpoint of the phrase"></div>
    <div class="rail">${a.times.map((v,j)=>'<i style="left:'+100*(i?v-start:(end-start)*j/m.beats)/(m.sourceEnd-m.sourceStart)+'%"></i>').join('')}</div>
    <p>${fixed(end-start)} seconds · Pads ${keys.join(' → ')} · Second tap +${fixed(i?hits[1].seconds-start:portable.events[1].beat*(end-start)/m.beats,3)} s</p></section>`;
});
writeFileSync('dist/Echo-Compare.html',`<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><title>Mleko · Echo</title>
<style>
*{box-sizing:border-box}body{margin:auto;padding:32px 4%;max-width:1540px;background:#090e1c;color:#fff3df;font:16px/1.5 system-ui}header,h2,nav{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}header{border-bottom:1px solid #394155;padding-bottom:16px}b{font-size:24px;letter-spacing:-1px}em{color:#ff5d9d;font-style:normal}span,small{font:13px monospace;color:#bec9df}h1{letter-spacing:-.045em;font-size:clamp(28px,4vw,54px);margin:24px 0 0}p{margin:8px 0 22px;color:#bac6db}.pair{display:grid;grid-template-columns:1fr 1fr;gap:18px}section{--ink:#77eee6;background:#10192a;padding:0 16px;border:1px solid #2b374e;border-radius:14px;min-width:0}section+section{--ink:#ff72a5}h2{font-size:20px;color:var(--ink)}.crop{overflow:hidden;aspect-ratio:804/421;border-radius:6px}.crop img{width:164.18%;transform:translate(-18.1%,-10.9%);display:block}.rail{height:2px;background:#45536c;position:relative;margin:25px 3px 12px}.rail i{position:absolute;width:2px;height:14px;top:-6px;background:var(--ink)}section p{font:14px/1.6 monospace;margin-top:16px}
nav{justify-content:flex-start;margin:28px 0 16px}button{font:inherit;background:#141e33;color:inherit;border:1px solid #384860;padding:6px 14px;border-radius:20px;cursor:pointer}button[aria-pressed=true]{color:#101525;background:#ffdfc4}#shot{max-width:100%;display:block;margin:auto;border-radius:8px}details{margin-top:28px}summary{cursor:pointer}table{width:100%;text-align:left;border-collapse:collapse}td,th{padding:8px;border-bottom:1px solid #354059} @media(max-width:800px){.pair{grid-template-columns:1fr}td,th{padding:4px;font-size:12px}}
</style>
<header><b>mleko<em>.</em> &nbsp; / &nbsp; Echo</b><small>REFRAIN &nbsp; / &nbsp; BLOOD + WASM</small></header>
<h1>Six beats, a faster return</h1>
<p>In a local test we sped the phrase up 20%, raised it three semitones, filtered the bass and added a backing layer. Echo measured <strong>+${fixed(a.tempo*100,1)}% tempo</strong> and <strong>+${a.semitones} semitones</strong>. The two views show the same point in the phrase.</p>
<div class=pair>${pairs.join('')}</div>
<p>The ticks mark beat boundaries on the same time scale. At the return, the score rotates the forms ${Math.round(o.turn*360)}°, changes hue by ${Math.round(o.hue*360)}° and moves the taps by ${o.shift} pads. The second tap also follows the score’s swing.</p>
<nav aria-label="Full screenshots">${pictures.map(name=>'<button>'+name+'</button>').join('')}</nav><img id=shot alt="Full player screenshot">
<details open><summary>Controlled tests on Night Current</summary><table><tr><th>Test</th><th>Speed applied</th><th>Speed found</th><th>Shift found</th><th>Similarity</th></tr>
${cases.map(c=>'<tr><td>'+c.name+'</td><td>'+(c.options.local?'Variable':fixed(c.speed,2)+'×')+'</td>'+(c.m?'<td>'+fixed(1+c.m.alignment.tempo,3)+'×</td><td>'+c.m.alignment.semitones+' st</td><td>'+fixed(100*c.m.similarity,1)+'%</td>':'<td colspan=3>No match</td>')+'</tr>').join('')}</table></details>
<p>These are offline captures from muted Chromium. Similarity describes each match, not the probability of recognising a phrase in another track. The controls also rejected silence and the combined edit under tighter tempo and key limits.</p>
<script>const images=${JSON.stringify(images)},buttons=document.querySelectorAll('button');for(const b of buttons)b.onclick=()=>{for(const n of buttons)n.setAttribute('aria-pressed',String(b===n));document.querySelector('#shot').src=images[b.textContent]};buttons[1].click()</script></html>`);
