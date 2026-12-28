import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { makeGallery } from './screenshot-gallery.mjs';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const read = name => JSON.parse(readFileSync('evidence/'+name+'.json'));
const ui=read('refrain'), takes=read('refrain-gestures');
for (const k of ['codeToVisual','visualToCode','apply','archiveRoundtrip','dropAudio','silentControl'])
  assert(ui[k],k);
assert.deepEqual(ui.matches,ui.freshDrop);
assert.equal(ui.matches.length,2);
assert(ui.matches.every((p,i) => ui['compare'+i].maximum===0 && p.at>p.from));
assert(ui.recallVsOff.meanAbsoluteRGB>0.1 && ui.halfVsFull.meanAbsoluteRGB>0.1);
assert(ui.silentControl);
assert.equal(ui.browserErrors.length+ui.network.length+takes.errors.length+takes.requests.length,0);
assert.equal(takes.portable.events.length,2);
assert.equal(takes.recordAndRecall.length,4);
assert.equal(takes.relinked.length,2);
makeGallery('Refrain','Refrain',[
  ['Studio','Motion','Night Current · 2 returns','Find the echo',
   'The lowest lane links each original in blue to its return in pink. Choose a pair in the inspector. Use the arrow keys to compare the next four captures.'],
  ['Original0','Original','Beat 4 · 2.02 s','The first phrase',
   'Three voices turn independently. The lead is partway from turbine to lotus. The score will remember this movement when the sound comes back.'],
  ['Unchanged','Mix 0%','Beat 20 · 9.19 s','A different turn',
   'With Visual mix at zero, the authored iris transition takes over at this point. The gesture setting is independent.'],
  ['Half','Mix 50%','Beat 20 · 9.19 s','Both poses together',
   'The renderer draws the two ensembles separately, then mixes the images. Scrub or change the fade to see how one gives way to the other.'],
  ['Return0','Mix 100%','Beat 20 · 9.19 s','Back to the first pose',
   'At full recall this preview matches the original at beat 4, pixel for pixel. Lead-in starts the preview two beats before the return.'],
  ['Return1','Swarm','Beat 52 · 23.53 s','A second return',
   'The second phrase brings back a swarm from beat 36. It had a stronger match at 89.8%. Set the threshold to 0.8 to keep only this pair in the demo.'],
  ['Source','Source','Refrain.mleko','Write the rule',
   'Eight beats per window, a new candidate every four beats and a 70% threshold. Edit the highlighted block, return to Scene and apply the project.'],
  ['Stage','Stage','Beat 20 · Milk +','The live composite',
   'The earlier pose sits over the current recording. Stage keeps the audio, touch response and Milk feedback moving forward.'],
  ['Gestures','Takes','Performance · Pearls','Play it once',
   'Choose Takes and Record. Play 1–9 during a source phrase. Here the two taps have already returned while the take still holds just two events. Recall switches the repeats on and off.'],
  ['Silence','No matches','Silent recording','Leave room for silence',
   'A silent file clears the old pairs. For a musical variation, try a shorter span, a smaller step or a looser threshold. The original score still plays when nothing matches.'],
  ['Phone','Mobile','Motion · 390 px','Compare by touch',
   'Use Original and Return to jump to matching beats. Scroll down to find the full timeline, then tap a coloured region to choose another passage.'],
]);
