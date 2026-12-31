import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeGallery } from './screenshot-gallery.mjs';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const read = name => JSON.parse(readFileSync('evidence/'+name+'.json'));
const ui=read('variations'), takes=read('variation-gestures');
assert(ui.codeToVisual && ui.visualToCode && ui.seekExact && ui.archiveRoundtrip && ui.apply);
assert(ui.silentControl && ui.dropAudio && takes.portableUnchanged);
assert.equal(ui.plainRefrain.maximum,0);
assert.deepEqual(ui.matches,ui.freshDrop);
assert.equal(ui.browserErrors.length+ui.network.length+takes.errors.length+takes.requests.length,0);
const visits = ui.matches.filter(m=>m.from===32);
assert.deepEqual(visits.map(v=>v.evolution.inputs.visits),[1,2,3]);
const shot = name => 'data:image/png;base64,'+
  readFileSync('evidence/Variations'+name+'.png').toString('base64');
const hue = ['#7fe6de','#ffd67f','#bcadff','#ff81ad'];
const cards = [null,...visits].map((match,i)=>{
  const e=match?.evolution.outputs, first=visits[0];
  const events=i ? takes.returns[i-1].hits : takes.portable.events;
  if (i) {
    assert.equal(takes.returns[i-1].returnBeat,match.at);
    assert.deepEqual(takes.returns[i-1].evolution,match.evolution);
    assert(ui.frames[i-1].differences.every(d=>d.meanAbsoluteRGB>0.3));
  }
  const time=i ? (match.start+match.end)/2 : (first.sourceStart+first.sourceEnd)/2;
  const beat=i ? match.at : first.from;
  const delay=events[1].beat-(i ? beat : 0);
  const title=i ? 'Visit '+i : 'Original';
  const data = [
    ['Turn',Math.round((e?.turn??0)*360)+'°'],
    ['Hue',Math.round((e?.hue??0)*360)+'°'],
    ['Pads',events.map(hit=>hit.key).join(' → ')],
    ['2nd tap',delay.toFixed(3)+' beat']
  ];
  return `<article style="--ink:${hue[i]}">
    <div><h2>${title}</h2><span>BEAT ${beat+3} &nbsp; / &nbsp; ${time.toFixed(2)} s</span></div>
    <img alt="${title} at beat ${beat+3}" src="${shot(i ? 'Visit'+i : 'Original')}">
    <footer>${data.map(([label,value])=>`<span>${label} <strong>${value}</strong></span>`).join('')}</footer>
  </article>`;
}).join('');
writeFileSync('dist/Variations-Compare.html',`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mleko · Variations</title>
<style>
*{box-sizing:border-box}body{background:#080d19;color:#fff4df;font:16px/1.3 Arial,sans-serif;margin:0}
main{width:min(96%,1540px);margin:auto;padding:20px 0 30px}
header,article div,footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
header{margin-bottom:20px}h1,h2{margin:0;letter-spacing:-.04em}h1{font-size:32px}
h1 b{color:#ff6ba1}header p{font-size:17px;color:#cad2ea;margin:0}
section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px}
article{border:1px solid #29334b;border-radius:12px;background:#0e1526;overflow:hidden}
article div,footer{padding:10px 20px}h2{font-size:23px;color:var(--ink)}h2:before{content:'';display:inline-block;width:10px;height:10px;background:var(--ink);border-radius:100%;margin-right:12px;vertical-align:3px}
img{display:block;width:100%}article div span,strong{font:600 15px monospace}
article div span{color:#cbd2e5;font-size:14px}footer{color:#bcc4d8;font-size:14px;padding-block:14px}
strong{color:var(--ink);margin-left:4px}small{display:block;margin:16px 0 0;color:#a6b0ca;font-size:14px}
@media(max-width:1130px){section{grid-template-columns:1fr}main{max-width:880px}}
@media(max-width:580px){footer{display:grid;grid-template-columns:1fr 1fr;padding:12px}strong,footer,article div span{font-size:12px}article div{padding:10px}h1{font-size:24px}header p{font-size:15px}}
</style></head>
<body><main><header><h1>Mleko <b>/</b> Variations</h1><p>Night Current &nbsp; · &nbsp; One six-beat phrase, three returns</p></header>
<section>${cards}</section>
<small>Motion preview at the midpoint of each phrase. Pad numbers and timing come from the same two recorded taps, measured from each phrase start.</small>
</main></body></html>`);
makeGallery('Variations','Variations',[
  ['Studio1','Evolution','Night Current · 6 beats','Follow one phrase',
    'Choose the second original and its first visit. The four readings compare this return with the source. Pick a visual or gesture control to change what drives it.'],
  ['Original','Original','Beat 35 · Original','The first iris',
    'The six beats beginning at beat 32 come back three times. Use the arrow keys to compare these captures at the same musical position.'],
  ['Visit1','Visit 1','Beat 43 · Return at 40','A slight turn',
    'The recorded gesture on pads 9 and 4 comes back on 1 and 5. The second tap now lands 0.528 beat into the phrase.'],
  ['Visit2','Visit 2','Beat 51 · Return at 48','A second rotation',
    'The score uses the new visit count and the brightness change. The same two taps now trigger pads 2 and 6.'],
  ['Visit3','Visit 3','Beat 59 · Return at 56','From petals to silk',
    'Greater abstraction stretches the forms into flowing strands. The final pair of taps plays on pads 3 and 7, with the second tap at 0.611 beat.'],
  ['Takes','Takes','Stage · Pearls','Keep the performance',
    'Open Takes and record on keys 1–9. Pick the phrase beginning at beat 32 to link the first tap to it. Recall plays the variations. Replay plays the original.'],
  ['Source','Source','Variations.mleko','Edit a typed rule',
    'Changing Shift to two pads per visit updates the highlighted rule. Edit the coefficients here or in Scene. Apply commits the draft. Save project includes the imported scores.'],
  ['Stage','Stage','Visit 3 · Milk +','The live composite',
    'The earlier pose evolves over the current recording. Stage keeps the live audio, manual performance and Milk feedback moving forward.'],
  ['Silence','No matches','Silent recording','A clean slate',
    'Silence clears the old pairs. For music with less literal repeats, try a shorter span, a smaller step or a slightly lower threshold in Settings.'],
  ['Phone','Mobile','Motion · 390 px','Edit by touch',
    'Choose a visit. Scroll the inspector to edit the inputs behind each effect. Scroll down to find the full timeline.'],
]);
