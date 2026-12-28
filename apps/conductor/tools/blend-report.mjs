import { makeGallery } from './screenshot-gallery.mjs';
// Offline stills from the actual packed application, with the two versions
// of the same drop aligned for a direct visual comparison.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const results = JSON.parse(readFileSync('evidence/blends.json'));
assert(results.auditionAndRestore && results.zipRoundTrip && results.sourceRoundTrip);
assert.equal(results.browserErrors.length + results.network.length, 0);
const slides = [
  [
    'Timeline',
    'Buildup',
    '0:06.00',
    'The six-second key',
    'The selected key sends 85 parts Trance and 15 parts Techno into a buildup. The coloured bands include the reaction and the sound beneath it.',
  ],
  [
    'Drop',
    'Drop',
    '0:14.32',
    'The applied drop',
    'The attack is immediate. The mix jumps to 67% Metal and 32% Techno. The 25-beat release lets the underlying timeline reappear.',
  ],
  [
    'Preview',
    'Draft',
    '0:14.32',
    'The same drop, reweighted',
    'Only the Metal weight in the drop rule changed, from 72 to 0. Techno takes the full reaction. Switch between Drop and Draft to compare the same frame.',
  ],
  [
    'Source',
    'Source',
    'DSL',
    'One editable score',
    'Source selects the statement for this reaction. Here the draft also changes the attack and release. Place the caret on a mix and choose Blends to return to its controls.',
  ],
  [
    'Mobile',
    'Mobile',
    '390 px',
    'A smaller surface',
    'Choose a key or reaction in the same project. Scroll to its faders and timing controls, then preview the result on Stage.',
  ],
  [
    'MobileStage',
    'Stage',
    '390 px',
    'The mobile preview',
    'The stage takes over while the preview is active. End preview returns to the editor and restores the applied weights.',
  ],
];
makeGallery('Cascade', 'Blend', slides);
