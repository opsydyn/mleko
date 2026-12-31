import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { makeGallery } from './screenshot-gallery.mjs';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const read = (name) => JSON.parse(readFileSync('evidence/momentum' + name + '.json'));
const ui = read('');
const vertices = read('-vertices');
for (const k of ['codeToVisual', 'visualToCode', 'apply', 'archiveRoundtrip'])
  assert(ui[k], k);
for (const r of [ui, vertices]) assert.equal(r.browserErrors.length + r.network.length, 0);
assert(vertices.resetControl.sameOnset);
assert.equal(ui.onsetDifference.maximum, 0);
assert.equal(ui.reset.velocity.bloom, 0);
assert(ui.handoff.velocity.bloom > 0);
const speed = (100 * vertices.fixed[0].particles.position.speedRatio).toFixed(3);
const time = vertices.fixed[0].time;
const stamp = (t) => t.toFixed(3) + ' s';
const after = stamp(time + 0.5);
const bloom = (100 * ui.turn.weights.bloom).toFixed(1);
makeGallery('Continuum · Momentum', 'Momentum', [
  [
    'Handoff',
    'Redirect',
    'Beat 16 · ' + stamp(time),
    'Keep the outgoing motion',
    'Bloom holds 64.8% of the shape, still gaining 16.1 percentage points per second. With the rigs held still, the particles retained ' +
      speed +
      '% of their incoming speed at the redirect.',
  ],
  [
    'Turn',
    'Carry',
    after,
    'The lotus keeps opening',
    'Half a second into the iris key, bloom has reached ' +
      bloom +
      '%. Follow its blue curve as it crests and falls. Compare Reset at the same instant.',
  ],
  [
    'Reset',
    'Reset',
    after,
    'Start from rest',
    'Only the incoming momentum setting has changed. At beat 16 both versions have the same pose. Reset stops the previous transfer, then starts moving toward iris.',
  ],
  [
    'Morph',
    'Blend',
    'Beat 20',
    'All three actors are live',
    'The curve colours match the entity list. Arrows mark rising and falling shares. The preview rate adds up the shares gained per second. Choose Lead-in and press Play to watch the turn.',
  ],
  [
    'Iris',
    'Landing',
    'Beat 24',
    'Arrive at rest',
    'The iris has reached 100% and the blend has stopped. Its own articulated parts and the independent abstraction lane can keep moving.',
  ],
  [
    'Four',
    'Four forms',
    'Last drop + 26 beats',
    'Redirect twice',
    'Key 9 turns the live mixture of bloom, shards and iris toward halo. The clock reconstructs all four weights and their rates on a direct seek.',
  ],
  [
    'Source',
    'Source',
    'Momentum.mleko',
    'One setting per morph',
    'Add momentum: carry after twist. The previous key can keep its original syntax. Selecting Scene takes you back to this statement on the timeline.',
  ],
  [
    'Stage',
    'Stage',
    'Beat 20',
    'The live composite',
    'Stage samples the same pose with the linked feedback shader, audio layers and performance controls.',
  ],
  [
    'Phone',
    'Mobile',
    '390 px',
    'Inspect a turn by touch',
    'Open Motion and select key 3. Scroll the inspector to change Momentum. The coloured Blend lane is below the entity and key editors.',
  ],
]);
