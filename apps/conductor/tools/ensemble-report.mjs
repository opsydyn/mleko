import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { makeGallery } from './screenshot-gallery.mjs';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const read = name => JSON.parse(readFileSync('evidence/' + name + '.json'));
const ui=read('ensemble'), takes=read('takes'), solo=read('dynamics');
for (const k of ['codeToVisual','visualToCode','apply','archiveRoundtrip']) assert(ui[k],k);
assert.deepEqual(ui.middle.weights,solo.solo.weights);
assert.equal(ui.middle.voices.length,3);
assert.equal(takes.entry,'Ensemble');
assert.equal(ui.browserErrors.length+ui.network.length+takes.errors.length+takes.network.length,0);
assert(takes.scheduled.length === 3 && takes.maxBeatDeviation < 0.125);
makeGallery('Dynamics · Ensemble · Takes','Ensemble',[
  ['Studio','Ensemble','Beat 20','Three voices, one clock',
   'The lead is turning into an iris. Luna is still mostly lotus and Sol has landed. Select a name to edit its independent keys while all three keep their places.'],
  ['Dynamics','Dynamics','Beat 20 · Solo','Shape the turn',
   'The same lead in isolation. Change Inertia, Damping and Spring to adjust its path. Continuous carries the velocity and acceleration into the next morph.', ''],
  ['Position','Coupling','Luna · Place','Pull the lead closer',
   'Positive coupling pulls the two forms together as they change. Sol uses a negative value to push away. Try zero to hold a voice in place.'],
  ['Swarm','Swarm','First drop','Three simultaneous flights',
   'The lead sends 144 shards into flight. Luna sends 48 irises and Sol sends 84 blooms. Their returns land on different beats.'],
  ['Source','Source','Ensemble.mleko','Change a single voice',
   'The highlighted statement belongs to Luna. The visual edit changed its spring to 0.15. Return to Scene to edit the same track.'],
  ['Stage','Stage','Beat 20 · Stage','The live composite',
   'Close Scene to see the three voices on Stage with the Milk feedback layer. The same imported instruments supply the playable dots and pearls.'],
  ['TakesStage','Takes','Performance · Stage','Play a gesture again',
   'Choose Takes and Record, then press keys 1–9. Stop, select a tap and change its beat, key or level. Save keeps just the gestures. Replay follows the current recording.', ''],
  ['Phone','Mobile','Motion · 390 px','Edit by touch',
   'The track selector sits above the inspector. Scroll down for the timeline and choose Place on a secondary voice to change its position.'],
  ['TakesPhone','Mobile takes','Performance · 390 px','Carry a take to another track',
   'Open audio on Stage. Use Open in Takes to load the gesture file and replay it on the new pearls. No genre metadata is required.', '']
]);
