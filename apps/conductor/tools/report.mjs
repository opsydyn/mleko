import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const read = (file) => readFileSync(file, 'utf8');
const report = (name) => JSON.parse(read('evidence/' + name + '.json'));
const browser = report('browser'),
  studio = report('studio'),
  live = report('studio-live'),
  composition = report('composition'),
  imports = report('imports'),
  renders = Object.values(report('audio').renders);
const log = read('evidence/build.log');
const native = log.match(/passed=(\d+) failed=0/)[1];
const node = log.match(/pass (\d+)\s+ℹ fail 0/)[1];
assert.ok(
  browser.moduleIdentity && !browser.networkRequests.length && !browser.consoleErrors.length
);
assert.ok(log.includes('Parity passed for Ice, Lacquer, Phantom Midway and Taffeta'));
const { points, operations, targets, manual } = composition;
assert.equal(points, 9);
assert.ok(Number.isInteger(operations) && operations > 0);
assert.equal(targets, 8);
assert.equal(manual, true);
assert.ok(composition.playback && composition.reducedMotion && composition.thread);
assert.ok(!composition.errors.length && !composition.network.length);
const thread = read('examples/Thread.mleko')
  .split('  let stereo :')[1]
  .split('  on kick')[0]
  .trim();
const threadCode = ('let stereo : ' + thread)
  .replaceAll('\n  ', '\n')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replace(/\b(let|bind|Signal|StereoField|Memory|Passage|envelope|discover)\b/g, '<b>$1</b>')
  .replace(/\b(stereo|gems|ring|pull)\b/g, '<i>$1</i>');

// Extract the actual links from the shipped score so the examples stay in
// step with changes to the instruments and their coefficients.
assert.ok(
  imports.moduleIdentity &&
    imports.editorRoundTrip &&
    imports.sessionEdits &&
    imports.dependencyOverride &&
    imports.downloadExact
);
assert.ok(!imports.network.length && !imports.errors.length);
const entry = read('Moire.mleko').trimEnd().split(/\r?\n/);
const uses = entry.map((line) => line.trim()).filter((line) => line.startsWith('import '));
assert.equal(uses.length, 3);
const esc = (line) => line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const prelude = uses
  .map((line) =>
    esc(line)
      .replace(/\b(import|from|with)\b/g, '<b>$1</b>')
      .replace(/"([^"]+)"/g, '<i>"$1"</i>')
  )
  .join('\n');
const links = read('Moire.mleko')
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => /^(?:let \w+\s*:\s*Signal\b|bind (?:ring|backdrop)\.)/.test(line));
assert.equal(links.filter((line) => line.startsWith('bind ')).length, targets);
const code = links
  .map((line) => {
    const clean = esc(line);
    return clean
      .replace(/\b(let|bind|Signal)\b/g, '<b>$1</b>')
      .replace(/\b(pearls|field|ring|backdrop)\b/g, '<i>$1</i>');
  })
  .join('\n');
assert.ok(studio.offline && studio.moduleIdentity && studio.rejectedSafely && studio.undo);
assert.ok(studio.isolated && studio.zipRoundTrip && studio.swap === 'Lacquer.mleko');
assert.equal(studio.changed.length, 3);
assert.ok(live.trackStarts === 1 && live.trackStops === 0 && live.clockAdvanced && live.redo);
assert.ok(
  live.nestedByteExact && live.nestedReopen && live.missingImportRejected && live.draftProtected
);
for (const test of [studio, live]) assert.ok(!test.network.length && !test.errors.length);
const patch = report('patch'),
  patchTools = report('patch-tools'),
  four = report('patch-performance');
for (const test of [patch, patchTools, four])
  assert.ok(test.offline && !test.network.length && !test.errors.length);
assert.ok(
  patch.moduleIdentity &&
    patch.drag &&
    patch.codeToPatch &&
    patch.patchToCode &&
    patch.typedRejection &&
    patch.invalidDraftProtected &&
    patch.zipRoundTrip
);
assert.deepEqual(patch.original, { actor: 'Corona', scatter: 0.85, count: 8 });
assert.deepEqual(patch.applied, { actor: 'Orrery', scatter: 0.37, count: 8 });
assert.ok(
  patchTools.newSignal &&
    patchTools.mix &&
    patchTools.undo &&
    patchTools.indexedPulse &&
    patchTools.swap &&
    patchTools.disconnect &&
    patchTools.layout
);
assert.deepEqual(patchTools.wasm, [64, 3, 9, 1, 0.26]);
assert.ok(
  four.manual &&
    four.reloaded &&
    four.check.actor === 'Spindle' &&
    four.check.key4 === 1 &&
    four.check.key3 === 0 &&
    four.check.scatter === 1 &&
    Math.abs(four.check.lightBoost - 1) < 1e-6
);
const replay = report('rehearsal');
assert.ok(replay.comparisons === 11268 && replay.maxError < 1e-12 && replay.beats === 44);
const scene = report('scene'),
  cues = report('scene-cues'),
  events = report('scene-events'),
  layout = report('scene-layout');
for (const test of [scene, cues, events])
  assert.ok(test.offline && !test.network.length && !test.errors.length);
assert.ok(scene.roundTrip && scene.zip && scene.keypress);
assert.deepEqual(scene.applied, {
  name: 'Aurora',
  parts: 192,
  key4: 1,
  key3: 0,
  buildup: 8,
  breakdown: 12,
  members: 184,
  returns: true,
  sameModule: true,
  original: true,
});
assert.ok(
  scene.burst.count === 184 &&
    scene.burst.flight === 0.875 &&
    scene.returning.flight === 0.5 &&
    scene.returning.to === 'aurora'
);
assert.ok(
  cues.drag &&
    cues.retime &&
    cues.protectedDraft &&
    cues.removePair &&
    cues.relink &&
    cues.undo &&
    cues.redo &&
    cues.applied.linked &&
    cues.applied.moduleIdentity
);
assert.ok(
  events.localJson &&
    events.load &&
    events.emit &&
    events.pauseResume &&
    events.draftPreserved &&
    events.planPreserved &&
    events.burst.count === 144
);
assert.ok(layout.phoneEdit && layout.repeat && layout.depthPick && !layout.errors.length);
const scenes = [
  ['Scene', 'Moiré / Breakdown', 'Corona · 96% abstract'],
  ['SceneAurora', 'Aurora / Solo', 'New entity · 192 moving parts'],
  ['SceneCode', 'Geometry in Code', 'One sphere in a 24-fold repeat'],
  ['SceneSphere', 'Code back to Scene', 'Gold pearls · new scale expression'],
  ['SceneMorph', 'Spindle to Aurora', 'Beat 6.56 · 3-beat morph'],
  ['SceneSwarm', 'Release the prisms', 'Beat 7 · 184 members'],
  ['SceneReturn', 'Reassemble Aurora', 'Beat 11.45 · 4-beat return'],
  ['ScenePatch', 'A playable morph', 'Pearl 4 → Aurora'],
  ['SceneStage', 'Stage after key 4', 'Reopened from Moire-Aurora.zip'],
  ['SceneAgents', 'Agent rehearsal', 'Builder · tool call · 144 members'],
];
const moire = [
  ['Patch', 'Moiré / Canvas', 'Taffeta · Ice · Phantom Midway'],
  ['PatchEdit', 'Beat to scatter', 'Replace a signal and keep its actor'],
  ['PatchCode', 'Cable to source', 'The binding in Moire.mleko'],
  ['PatchMix', 'Mix a new Signal', 'Combine sources in one expression'],
  ['PatchFour', 'The fourth pearl', 'A single pulse drives three controls'],
  ['PatchStrike', 'Stage after key 4', 'Reopened from Moire-Four.zip'],
  ['Studio', 'Edit the project', '3 files ready · 72 grooves · 104 threads'],
  ['Swap', 'Replace Ice with Lacquer', '3 repeats · 72 grooves retained'],
  ['Diagnostic', 'Trace a type error', 'Taffeta.mleko · line 7 · column 8'],
  ['Imports', 'Moiré / Sources', '3 imports · ' + entry.length + ' lines'],
  ['Moire', 'Moiré / Stage', '64 grooves · 9 pearls'],
  ['Moire-Scatter', 'Pearl 1 / Transient', 'Prisms scatter'],
  ['Moire-Widen', 'Pearl 2 / Stereo width', 'Petals open'],
  ['Moire-Weave', 'Moiré / Weave', 'Discover and pin passages'],
];
const originals = [
  ['Ice', 'Ice', '52 grooves · 5 repeats'],
  ['Lacquer', 'Lacquer', '108 grooves · 3 repeats'],
  ['Midway', 'Phantom Midway', 'Milk graph · Orrery'],
  ['Taffeta', 'Taffeta', '92 threads · 9 pearls'],
  ['Duet-Stage', 'Duet / Stage', 'Memory&lt;Pitch, Mark&lt;Clip&gt;&gt;'],
  ['Duet-Weave', 'Duet / Weave', 'Memory&lt;Passage&gt;'],
];
function gallery(shots, start, offset = scenes.length) {
  return shots
    .map(([key, title, description], i) => {
      const png = readFileSync('evidence/' + key + '.png');
      assert.equal(png.readUInt32BE(16), 1360);
      assert.equal(png.readUInt32BE(20), 920);
      const id = String(i + start + offset + 1).padStart(2, '0');
      return `<button aria-label="Enlarge ${title}"><img width="1360" height="920" alt="${title} performance view" src="data:image/png;base64,${png.toString('base64')}"><span><strong><small>${id}</small>${title}</strong><em>${description}</em></span></button>`;
    })
    .join('\n');
}
const frames = renders.reduce((a, r) => a + r.frames, 0).toLocaleString('en-US');
const error = Math.max(...renders.map((r) => r.maxError)).toExponential(3);
const logo = read('assets/wordmark.svg');
writeFileSync(
  'dist/Verification.html',
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>Mleko · Moiré · Scene studio</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}body{background:#080b15;color:#fff0d9;font:16px/1.5 Arial,sans-serif;max-width:1450px;padding:0 4vw;margin:auto}
header,span,strong{display:flex;align-items:center}header,span{justify-content:space-between}header{padding:24px 0;border-bottom:1px solid #fff3}svg{width:106px}
small,em{font:12px/1.5 monospace}small{color:#ff81ab;letter-spacing:1px;margin-right:12px;text-transform:uppercase}
h1{font:italic clamp(60px,6.6vw,98px)/1 Georgia,serif;letter-spacing:-.06em;margin:28px 0 8px}h2{font-size:clamp(25px,3vw,42px);line-height:1.15;letter-spacing:-.05em;margin:32px 0 12px}
p{color:#c1bfca;max-width:820px}section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px;margin:26px 0}
button{color:inherit;font:inherit;cursor:zoom-in;background:#121623;border:1px solid #fff2;padding:0;border-radius:8px;overflow:hidden;text-align:left}img{width:100%;height:auto;display:block}
button:hover,button:focus-visible{border-color:#85e6e3}span{padding:16px;flex-wrap:wrap;gap:6px}em{color:#b4b1bd}
details{border-block:1px solid #fff3;padding:16px 0}summary{cursor:pointer;color:#85e6e3;font-weight:bold}pre{overflow:auto;line-height:1.85;background:#121623;border-radius:8px;padding:20px}b{color:#ff81ab}i{color:#85e6e3;font-style:normal}
footer{padding:10px 0 40px;border-top:1px solid #fff3}dialog{border:none;background:none;max-width:99vw;padding:0}dialog::backdrop{background:#030510ef}dialog button{cursor:zoom-out;display:block;margin:auto}dialog img{max-height:91vh;max-width:96vw;object-fit:contain}
@media(max-width:850px){section{grid-template-columns:1fr}small{font-size:10px}svg{width:76px}}
</style>
<header>${logo}<small>Blood / WASM &nbsp; · &nbsp; Scene studio</small></header>
<h1>Scene studio</h1>
<p>Choose <b>Patch → Scene</b> in Moiré. The original breakdown turns a ring of petals into threads of light. In Solo, a new helix can be inspected from any angle before it becomes part of the performance.</p>
<em>Select a frame to enlarge it. Use the arrow keys to compare captures.</em>
<section aria-label="Scene views">${gallery(scenes.slice(0, 2), 0, 0)}</section>
<h2>One sphere, 24 pearls</h2>
<p>We created Aurora from the Helix template. Choosing gold in the inspector rewrote the sphere’s material in Midway.mleko. Changing the scale expression in Code updated every copy when we returned to Scene.</p>
<section aria-label="Geometry editing">${gallery(scenes.slice(2, 4), 2, 0)}</section>
<h2>From the buildup to the breakdown</h2>
<p>Aurora enters at the end of the buildup. In the breakdown, a two-beat explosion scatters 184 prisms. They spend four beats reassembling into the helix. The sections respond independently to a recording. The editor uses a rehearsal clock so any instant can be inspected without seeking the track.</p>
<section aria-label="Choreography">${gallery(scenes.slice(4, 8), 4, 0)}</section>
<h2>Two ways to trigger a scene</h2>
<p>We connected pearl 4 to Aurora in Canvas, saved the four files and reopened the ZIP. Key 4 drove the morph to 1. Key 3 left it at zero. In a separate rehearsal, an event from Builder triggered a drop in a draft with 144 prisms. The local trace left the active project untouched.</p>
<section aria-label="Trigger checks">${gallery(scenes.slice(8), 8, 0)}</section>
<h2>Patch canvas</h2>
<p>Open <b>Patch</b> in Moiré. Drag a cable from Taffeta’s round beat output to scatter, or connect a gold diamond to choose the actor. Switch between Canvas and Code to edit the same .mleko draft.</p>
<pre style="font-size:clamp(12px,1.1vw,16px);white-space:pre-wrap;overflow-wrap:anywhere"><code>${prelude}</code></pre>
<em>Select a frame to enlarge it. Use the arrow keys to compare captures.</em>
<section aria-label="Patch views">${gallery(moire.slice(0, 4), 0)}</section>
<p>We rewired scatter on the canvas, then edited the expression in Code. Back on the canvas, we changed the morph target from Corona to Orrery. After Apply project, the running engine reported Orrery and a scatter value of 0.37, down from 0.85 for the same input. A rejected connection left playback intact.</p>
<h2>The fourth pearl</h2>
<p>We built this variation entirely on the canvas. Choose <b>Open score</b> and select Moire-Four.zip. Press <b>4</b> in Stage with motion enabled. The fourth pearl drives the Spindle morph, scatters prisms and brightens the Milk layer. In a controlled check, key 4 drove the morph and scatter to 1 and added 1 to q13. Key 3 left the morph at zero.</p>
<section aria-label="Fourth pearl">${gallery(moire.slice(4, 6), 4)}</section>
<h2>Score studio</h2>
<p>Choose <b>3 imports</b> to edit any of Moiré’s source files beside the stage. Try a different instrument, check the project and apply your changes as the track plays.</p>
<section aria-label="Studio checks">${gallery(moire.slice(6, 10), 6)}</section>
<h2>Three edits in one project</h2>
<p>The draft changes Moiré to 72 grooves, Ice to four repeats and Taffeta to 104 threads. The type checker rejected an incorrect binding without disturbing playback. After correcting it, we applied all three edits together. Swapping Ice for Lacquer kept Moiré’s override and changed the echo to three repeats.</p>
<p>The project ZIP reopened with all four sources byte-for-byte intact. A separate playback check counted one track start and zero stops across a swap, undo and redo.</p>
<h2>Original Moiré</h2>
<section aria-label="Moiré performance">${gallery(moire.slice(10), 10)}</section><h2>One recording, two views</h2>
<p>When the first pearl detects an attack, the grooves ripple and prisms scatter. Stereo widening at the second pearl opens the petals. Choose Weave to pin a passage. Stage reads the new position directly from Moiré.</p>
<p>The browser test changed Ice’s echo count and reopened Moiré. The new echo count reached the same running engine. Selecting a local Taffeta with 88 threads changed the weave in both editors.</p>
<details><summary>Inspect the signal bindings in Moire.mleko</summary><pre><code>${code}</code></pre></details>
<h2>Thread</h2>
<p>Eight lines add stereo deformation and nine playable pearls to Ice. Open <strong style="display:inline">examples/Thread.mleko</strong> in the player to try it.</p>
<section aria-label="Thread example">${gallery([['Thread', 'Thread / Grooves', '52 grooves · 9 pearls']], moire.length)}<pre style="align-self:center; font-size:clamp(11px,1vw,15px);white-space:pre-wrap;overflow-wrap:anywhere"><code>${threadCode}</code></pre></section>
<h2>Original instruments and Duet</h2>
<p>Ice, Lacquer, Phantom Midway and Taffeta matched the sampled outputs of their original engines. Duet switches between Stage and Weave using a single compiled score.</p>
<section aria-label="Original instruments and Duet">${gallery(originals, moire.length + 1)}</section>
<footer><h2>Verification</h2>
<p>The saved Aurora project and the sample JSON run supplied a second timing check. We compared ${replay.comparisons.toLocaleString('en-US')} samples of ${replay.beats} beats at ${replay.tempos.join(', ')} BPM. Actor choices, cue types and populations agreed with Stage throughout. The maximum difference in morph phase, flight or abstraction was ${replay.maxError.toExponential(3)}.</p>
<p>The Scene editor passed checks at ${layout.widths.length} viewport widths from ${Math.min(...layout.widths)} to ${Math.max(...layout.widths)} pixels. Clicking a sphere selected the right declaration. Changing it into a gem and adding a repeat updated the preview. A separate test scrubbed 2,000 poses without growing the WASM heap.</p>
<p>The studio tests ran at ${studio.widths.length} viewport widths between ${Math.min(...studio.widths)} and ${Math.max(...studio.widths)} pixels. Opening an incomplete ZIP left the current score intact. A nested project retained its accented filenames, mixed line endings and UTF-8 byte order mark after an edit and export.</p>
<p>The import checks covered nested folders, reordered files, a renamed dependency, exact source downloads and edits from both views. All ${imports.rejected.length} invalid file selections left the active performance intact.</p>
<p>The Moiré test found ${points} pearls and verified manual triggers, playback and reduced motion. A pin moved by one sample in Weave appeared at the same time in Stage. Blood compiled ${operations} signal operations for ${targets} targets, including the membrane, actor transitions and Milk lighting.</p>
<p>${native} Blood tests and ${node} Node tests passed. The offline browser kept the same WASM instance across all four original instruments and both Duet views. We checked successful edits, rejected drafts, local recording handoff and playback controls.</p>
<p>A separate test evaluated 108,000 control snapshots across simulated loops without growing the WASM heap. The Web Audio comparison covered ${frames} stereo frames. The largest absolute sample error across loops, one-shot playback, track playback and monitor changes was ${error}.</p>
<p>Chromium ${browser.browser} used software WebGL through SwiftShader. These 1360 × 920 screenshots document visual output. A physical GPU and sustained frame rates were outside this run.</p></footer>
<dialog aria-label="Full frame"><button title="Close" aria-label="Close"><img alt=""></button></dialog>
<script>
const modal=document.querySelector('dialog'), full=modal.querySelector('img');
const frames=[...document.querySelectorAll('section img')];
let index;
function show(i) {
  index=(i+frames.length)%frames.length;
  full.src=frames[index].src;
  full.alt=frames[index].alt;
}
frames.forEach((img,i)=>img.parentElement.onclick=()=>{show(i); modal.showModal();});
modal.onkeydown=e=>{
  if(e.key==='ArrowRight'||e.key==='ArrowLeft') {
    e.preventDefault();
    show(index+(e.key==='ArrowRight'?1:-1));
  }
};
modal.onclick=()=>modal.close();
</script></html>`
);
