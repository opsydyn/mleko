import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const read = (file) => readFileSync(file, 'utf8');
const report = (name) => JSON.parse(read('evidence/' + name + '.json'));
const browser = report('browser'),
  renders = Object.values(report('audio').renders);
const log = read('evidence/build.log');
const native = log.match(/passed=(\d+) failed=0/)[1];
const node = log.match(/pass (\d+)\s+ℹ fail 0/)[1];
assert.ok(
  browser.moduleIdentity && !browser.networkRequests.length && !browser.consoleErrors.length
);
assert.ok(log.includes('Parity passed for Ice, Lacquer, Phantom Midway and Taffeta'));
const shots = [
  ['Ice', 'Ice', '52 grooves · 5 repeats'],
  ['Lacquer', 'Lacquer', '108 grooves · 3 repeats'],
  ['Midway', 'Phantom Midway', 'Milk graph · Orrery'],
  ['Taffeta', 'Taffeta', '92 threads · 9 pearls'],
  ['Duet-Stage', 'Duet / Stage', 'Memory&lt;Pitch, Mark&lt;Clip&gt;&gt;'],
  ['Duet-Weave', 'Duet / Weave', 'Memory&lt;Passage&gt;'],
];
const body = shots
  .map(([key, title, description], i) => {
    const png = readFileSync('evidence/' + key + '.png');
    assert.equal(png.readUInt32BE(16), 1360);
    assert.equal(png.readUInt32BE(20), 920);
    return `<button aria-label="Enlarge ${title}"><img width="1360" height="920" alt="${title} performance view" src="data:image/png;base64,${png.toString('base64')}"><span><strong><small>0${i + 1}</small>${title}</strong><em>${description}</em></span></button>`;
  })
  .join('\n');
const frames = renders.reduce((a, r) => a + r.frames, 0).toLocaleString('en-US');
const error = Math.max(...renders.map((r) => r.maxError)).toExponential(3);
const logo = read('assets/wordmark.svg');
writeFileSync(
  'dist/Verification.html',
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>Mleko · Phase 1 verification</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}body{background:#080b15;color:#fff0d9;font:16px/1.5 Arial,sans-serif;max-width:1450px;padding:0 4vw;margin:auto}
header,span,strong{display:flex;align-items:center}header,span{justify-content:space-between}header{padding:24px 0;border-bottom:1px solid #fff3}svg{width:106px}
small,em{font:12px/1.5 monospace}small{color:#ff81ab;letter-spacing:1px;margin-right:12px;text-transform:uppercase}
h1{font-size:clamp(34px,4.7vw,72px);line-height:1.04;letter-spacing:-.06em;margin:40px 0 16px}
p{color:#c1bfca;max-width:820px}section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px;margin:32px 0}
button{color:inherit;font:inherit;cursor:zoom-in;background:#121623;border:1px solid #fff2;padding:0;border-radius:8px;overflow:hidden;text-align:left}img{width:100%;height:auto;display:block}
button:hover,button:focus-visible{border-color:#85e6e3}span{padding:16px;flex-wrap:wrap;gap:6px}em{color:#b4b1bd}
footer{padding:10px 0 40px;border-top:1px solid #fff3}dialog{border:none;background:none;max-width:99vw;padding:0}dialog::backdrop{background:#030510ef}dialog button{cursor:zoom-out;display:block;margin:auto}dialog img{max-height:91vh;max-width:96vw;object-fit:contain}
@media(max-width:850px){section{grid-template-columns:1fr}small{font-size:10px}svg{width:76px}}
</style>
<header>${logo}<small>Blood / WASM &nbsp; · &nbsp; Phase 1</small></header>
<h1>Four instruments. One engine.</h1>
<p>All four instruments matched the sampled outputs of their original engines. Duet uses a single compiled score for both views. Select a frame to inspect the full 1360 × 920 capture.</p>
<section>${body}</section>
<footer><h2>Verification</h2>
<p>${native} Blood tests and ${node} Node tests passed. The offline browser kept the same WASM instance across all four instruments and both Duet views. We checked successful edits, rejected drafts, local recording handoff and playback controls.</p>
<p>The Web Audio comparison covered ${frames} stereo frames. The largest absolute sample error across loops, one-shot playback, track playback and monitor changes was ${error}.</p>
<p>Chromium ${browser.browser} used software WebGL through SwiftShader. These screenshots document visual output. A physical GPU and sustained frame rates were outside this run.</p></footer>
<dialog aria-label="Full frame"><button title="Close" aria-label="Close"><img alt=""></button></dialog>
<script>
const modal=document.querySelector('dialog'), full=modal.querySelector('img');
for(const button of document.querySelectorAll('section button'))button.onclick=()=>{
  const img=button.querySelector('img'); full.src=img.src; full.alt=img.alt; modal.showModal();
};
modal.onclick=()=>modal.close();
</script></html>`
);
