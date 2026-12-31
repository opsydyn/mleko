import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { makeGallery } from './screenshot-gallery.mjs';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const r = JSON.parse(readFileSync('evidence/continuum.json'));
for (const check of [
  'handlesReachable',
  'codeToVisual',
  'visualToCode',
  'apply',
  'archiveRoundtrip',
])
  assert(r[check], check);
assert.equal(r.browserErrors.length + r.network.length, 0);
for (const diff of [
  r.pixels.onsetVsDelayed,
  r.pixels.onsetAfterSeek,
  r.solidHandoff,
  ...Object.values(r.chainPixels),
])
  assert.equal(diff.maximum, 0);
assert.equal(Object.values(r.eight).filter((w) => w > 0).length, 8);
assert.equal(Object.values(r.four.weights).filter((w) => w > 0).length, 4);
const time = (t) => t.toFixed(3) + ' s';
makeGallery('Orbit · Continuum', 'Continuum', [
  [
    'Handoff',
    'Redirect',
    'Beat 16 · ' + time(r.interruptSeconds),
    'The instant the iris enters',
    'The previous morph is 12 beats into its 20-beat arc. Halo still contributes 35.2% and bloom 64.8%. Delaying the new key by a beat produced identical preview pixels at this instant.',
  ],
  [
    'Morph',
    'Three forms',
    'Beat 20 · ' + time(r.middleSeconds),
    'Three rigs in motion',
    'Halfway through the new key, the iris contributes 50%. The remaining half retains the previous proportions. Watch the meters in Entities as you drag the playhead.',
  ],
  [
    'Iris',
    'Landing',
    'Beat 24 · ' + time(r.landingSeconds),
    'The iris takes over',
    'All of the shape weight has reached the iris. Its 145 moving parts are defined in the score. The independent abstraction lane still carries 42%.',
  ],
  [
    'Four',
    'Four forms',
    'Last drop + 26 beats',
    'Two turns in quick succession',
    'The iris moves toward bloom, diverts toward the prism shards, then turns back toward halo. All four actors still contribute here. The three overlapping durations have separate handles.',
  ],
  [
    'Stage',
    'Stage',
    'Beat 20 · ' + time(r.middleSeconds),
    'The same pose on Stage',
    'The stage combines the live 3D surfaces with Milk feedback and the linked audio layers. Its camera and lighting differ from the editor preview.',
  ],
  [
    'Source',
    'Source',
    'Continuum.mleko',
    'Timing is the instruction',
    'Place a second morph before the first one finishes. The incoming key takes the entire live blend as its starting point. Use Source to jump to a statement and Scene to return to the same key.',
  ],
  [
    'Phone',
    'Mobile',
    '390 px',
    'A smaller viewport',
    'Choose Motion, then select key 3. Drag the image to orbit the blend. The timeline sits below the entity and key editors.',
  ],
]);
