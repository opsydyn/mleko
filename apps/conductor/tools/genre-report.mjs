import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const read = (file) => readFileSync(file, 'utf8');
const run = JSON.parse(read('evidence/genre.json'));
for (const key of [
  'fallback',
  'override',
  'zipRoundTrip',
  'patch',
  'weave',
  'reducedMotion',
  'moireOptIn',
  'alloy',
  'playback',
  'optedIn',
])
  assert.equal(run[key], true);
assert.deepEqual(run.errors, []);
assert.deepEqual(run.network, []);
assert.deepEqual(run.sameAudio[0], run.sameAudio[1]);

const score = read('Prism.mleko')
  .trim()
  .split('\n')
  .map((l) => l.trim());
const encode = (name) => {
  const b = readFileSync('evidence/Genre' + name + '.png');
  assert.equal(b.readUInt32BE(16), 1360);
  assert.equal(b.readUInt32BE(20), 920);
  return 'data:image/png;base64,' + b.toString('base64');
};
const highlight = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replace(/\b(bind|Signal|let)\b/g, '<b>$1</b>')
    .replace(/\b(song\.genre\.\w+)\b/g, '<mark>$1</mark>')
    .replace(/\b(field|backdrop|ring|pearls)\b/g, '<i>$1</i>');

const profiles = [
  [
    'Trance',
    'trance',
    '#9eeefa',
    'Lotus',
    'morph',
    'The stereo image unfurls a flower. Cyan ribbons spiral through the petals as the field widens.',
  ],
  [
    'Techno',
    'techno',
    '#bdff7b',
    'Turbine',
    'twist',
    'The beat clock advances a bank of lime gates. The turbine twists against the grid and beat passages push it towards abstraction.',
  ],
  [
    'Metal',
    'metal',
    '#ff886b',
    'Fracture',
    'scatter',
    'Crimson fault lines surround the turbine. Attacks and manual hits throw its blades into a swarm of 96 prisms.',
  ],
  [
    'Neutral',
    'other',
    '#f6cc92',
    'Amber',
    'opacity',
    'Warm ripples catch the light. The silk comes forward and stereo width still opens the form.',
  ],
];
const examples = [
  [
    '0:05',
    'Trance',
    'Lotus',
    'The flower opens into spirals as the stereo field spreads. The metered mix still carries grid lines and a trace of red.',
  ],
  [
    '0:10',
    'Metal',
    'Fracture',
    'Sustained mids and brighter attacks bring the red fractures forward. The earlier violet ribbons fade as the beat changes.',
  ],
  [
    '0:20',
    'Techno',
    'Turbine',
    'A more regular, bass-heavy pulse brings out lime gates and a tighter grid. The mix keeps following the recording.',
  ],
];
const selector = examples
  .map(
    ([time, lead], i) =>
      `<button style="--hue:${profiles.find((p) => p[0] === lead)[2]}" aria-pressed="${!i}" data-index="${i}">${time} · ${lead}</button>`
  )
  .join('');
const slides = examples
  .map(([time, lead, title, description], i) => {
    const m = run.evolving[i];
    const [label, key, color, , control] = profiles.find((p) => p[0] === lead);
    assert.equal(m.genre, key);
    const bars = profiles
      .map(
        ([name, group, ink]) =>
          `<div class="weight" style="--tone:${ink};--fill:${m.weights[group] * 100}%">${name}<span></span>${(m.weights[group] * 100).toFixed(1)}%</div>`
      )
      .join('');
    const binding = score.find((l) => l.startsWith('bind ring.' + control));
    return `<article style="--hue:${color}" ${i ? 'hidden' : ''}>
    <button class="picture" aria-label="Enlarge ${label}"><img width="1360" height="920" alt="${label} blend at ${time}" src="${encode('At' + m.time)}"></button>
    <div><small>${time} &nbsp; / &nbsp; ${label} leads</small><h2>${title}</h2><p>${description}</p>
    <div class="weights">${bars}</div><pre><code>${highlight(binding)}</code></pre></div>
  </article>`;
  })
  .join('\n');
const picture = (name, title) =>
  `<button class="picture" aria-label="Enlarge ${title}"><img width="1360" height="920" alt="${title}" src="${encode(name)}"></button>`;
const fixed = profiles
  .map(([label, key, color, title, control, text]) => {
    const m = run.profiles[key];
    assert.equal(m.weights[key], 1);
    assert.equal(m.level, run.profiles.other.level);
    return `<div>${picture(key === 'other' ? 'Other' : label, label)}<h3 style="color:${color}">${label}</h3>
   <p>${text}</p></div>`;
  })
  .join('');
writeFileSync(
  'dist/Prism-Guide.html',
  `<!doctype html>
<html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mleko · Prism · Genre study</title>
<style>
*{box-sizing:border-box}
:root{color-scheme:dark;--hue:#ff739f;--rule:#ffffff24}
body{margin:0 auto;padding:0 4vw 44px;background:#070c18;color:#faedda;font:16px/1.53 Arial,sans-serif;max-width:1600px}
header,nav,.read,.intro{display:flex;align-items:center;justify-content:space-between}
header,.intro{gap:20px;flex-wrap:wrap}
header{height:72px;border-bottom:1px solid var(--rule)}
header svg{width:93px}
small,.read,footer{font:12px/1.5 monospace;letter-spacing:1px}
small{text-transform:uppercase;color:var(--hue)}
.intro{margin:26px 0}
h1,h2,h3{letter-spacing:-.05em;line-height:1.04;margin:0}
h1{font-size:clamp(34px,4.2vw,70px)}
h2{font:italic clamp(40px,4.6vw,72px)/1 Georgia,serif;letter-spacing:-.04em;margin-top:8px}
h3{font-size:28px;margin-top:20px}
p{color:#c7c9d5;max-width:58ch}
.intro p{margin:10px 0 0;font-size:14px}
nav{border:1px solid var(--rule);border-radius:40px;padding:4px;gap:3px}
button{color:inherit;background:transparent;border:0;cursor:pointer;font:600 14px Arial,sans-serif;padding:0}
nav button{padding:10px clamp(11px,1.3vw,27px);border-radius:40px}
nav button:hover{color:var(--hue)}
nav [aria-pressed=true],nav [aria-pressed=true]:hover{background:var(--hue);color:#09101c}
article:not([hidden]),section{display:grid;align-items:center;grid-template-columns:minmax(0,2.4fr) minmax(290px,1fr);gap:3.6vw}
.picture{display:block;width:100%;border:1px solid var(--rule);border-radius:10px;overflow:hidden;cursor:zoom-in}
.picture:hover,.picture:focus-visible{border-color:var(--hue)}
img{display:block;width:100%;height:auto}
.read{border-top:1px solid var(--rule);padding:16px 0;color:var(--hue)}
pre{background:#0e1627;border-radius:8px;padding:17px;font:13px/1.65 monospace;white-space:pre-wrap;overflow-wrap:anywhere;margin:0}
b{color:#ff81ab}mark{background:none;color:var(--hue)}i{color:#b4c7fc;font-style:normal}
section{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;margin:45px 0 24px;padding-top:34px;border-top:1px solid var(--rule)}
footer{color:#babec9;border-top:1px solid var(--rule);padding-top:21px;letter-spacing:0}
dialog{background:transparent;padding:0;border:0;max-width:99vw}
dialog::backdrop{background:#030510ef}
dialog img{max-height:92vh;max-width:98vw;object-fit:contain;cursor:zoom-out}
@media(max-width:900px){article:not([hidden]),section{grid-template-columns:minmax(0,1fr);gap:24px}nav{width:min(100%,440px)}nav button{flex:1;font-size:12px;padding:10px 5px}header{gap:8px}header small{font-size:10px}}
.weights{margin:18px 0}
.weight{display:grid;grid-template-columns:7ch 1fr 6ch;align-items:center;color:var(--tone);gap:10px;font:13px/2 monospace}
.weight span{height:6px;border-radius:20px;padding:0;background:linear-gradient(to right,var(--tone) var(--fill),#ffffff16 var(--fill))}
#fixed{margin-top:16px}
@media(max-width:500px){nav button{font-size:11px}}
</style>
<header>${read('assets/wordmark.svg')}<small>Prism &nbsp; / &nbsp; Blood + WASM</small></header>
<main><div class="intro"><div><h1>One track in motion</h1>
<p>Night Current · No genre tag · Try the arrow keys to follow the mix.</p></div>
<nav aria-label="Compare playhead positions">${selector}</nav></div>
<div aria-live="polite">${slides}</div>
<section><div>${picture('Mixer', 'Custom blend')}<h3>Leave a style out</h3>
<p>Here Trance is switched off. Audio influence is set to 55%. The other 45% comes from a 70/30 blend of Techno and Metal. The highlighted moments above use the untouched audio estimate.</p></div>
<div>${picture('Patch', 'Acoustic patch')}<h3>Wire the measurements</h3>
<p>The Genre card carries four visual weights. The Audio card measures pulse regularity, bass, stereo width and treble energy. Route either set to a control or edit the corresponding signal in Code.</p></div>
<div>${picture('Auto', 'Contradictory genre tag')}<h3>Keep tags optional</h3>
<p>A Black Metal tag is enabled for this capture. The measured beat still favours the grid. The player starts with tags off for every new recording. Even when enabled, a recognised tag has at most 15% influence.</p></div>
<div>${picture('Alloy', 'Alloy visual score')}<h3>Write your own rules</h3>
<p>Alloy ignores all genre weights. It crossfades between green gates and red fractures directly from two acoustic controls.</p>
<pre><code>${highlight(
    read('Alloy.mleko')
      .trim()
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /^let (grid|fire) |^bind backdrop\.q1[12]/.test(l))
      .join('\n')
  )}</code></pre></div></section>
<h2>Hold a look</h2><p>Four manual choices at the same opening frame. These locks keep the selected material while the recording still drives the animation.</p>
<section id="fixed">${fixed}</section>
</main><footer>Offline Chromium captures · Software WebGL · 1360 × 920 · Values measured in the running Prism player<br>
The percentages describe the visual mix. They are heuristic responses to sound and do not measure genre classification accuracy.</footer>
<dialog aria-label="Full frame"><button aria-label="Close"><img alt=""></button></dialog>
<script>
const modal=document.querySelector('dialog'),full=modal.querySelector('img');
const pages=[...document.querySelectorAll('article')],options=[...document.querySelectorAll('nav button')];
const images=[...document.querySelectorAll('.picture img')];
let index=0,large=0;
function select(i){
  index=(i+pages.length)%pages.length;
  pages.forEach((p,k)=>{p.hidden=index!==k;options[k].setAttribute('aria-pressed',String(index===k))});
}
function show(i){
  large=(i+images.length)%images.length;
  full.src=images[large].src;
  full.alt=images[large].alt;
}
options.forEach((b,i)=>b.onclick=()=>select(i));
images.forEach((image,i)=>image.parentElement.onclick=()=>{show(i);modal.showModal()});
modal.onclick=()=>modal.close();
document.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();
  const step=e.key==='ArrowRight'?1:-1;
  if(modal.open)show(large+step);
  else {select(index+step);options[index].focus({preventScroll:true});}
};
</script></html>`
);
