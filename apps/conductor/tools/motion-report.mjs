import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { makeGallery } from './screenshot-gallery.mjs';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const report = JSON.parse(readFileSync('evidence/motion.json'));
for (const key of [
  'sharedGrid',
  'dragAndResize',
  'retarget',
  'codeToVisual',
  'visualToCode',
  'invalidDraftIsolated',
  'zipAndApply',
  'audioSync',
])
  assert(report[key], key);
assert.equal(report.browserErrors.length + report.network.length, 0);
const { initial, shorterIntro } = report;
const position = (i, progress = 0, grid = initial) => {
  const k = grid.entries[i];
  return (k.time + (progress * k.duration * 60) / grid.bpm).toFixed(3) + ' s';
};
const slides = [
  [
    'Morph',
    'Morph',
    position(2, 0.5),
    'Bloom into iris',
    'Orbit starts this morph one phrase in. At the midpoint the two forms contribute equally. The lower lane has already reached 42% abstraction.',
  ],
  [
    'Veil',
    'Abstraction',
    position(9, 1),
    'The last beat before impact',
    'A second lane dissolves the surface over three beats. It reaches 97% abstraction while the iris is still twisting back to the turbine.',
  ],
  [
    'Burst',
    'Swarm',
    position(4, 0.35),
    '144 prisms in flight',
    'The drop launches the swarm and starts a separate one-beat fade back to a solid surface. This view isolates the choreography in the 3D editor.',
  ],
  [
    'Stage',
    'Stage',
    position(4, 0.35),
    'The same instant on stage',
    'The live renderer layers the swarm over the Spectrum shader and Taffeta’s stereo field. The manual abstraction control is on Auto.',
  ],
  [
    'Return',
    'Return',
    position(5, 0.5),
    'Reassemble over two bars',
    'Six beats after the drop, the prisms begin to gather. At this frame the flight envelope is halfway back to zero.',
  ],
  [
    'Iris',
    'Iris',
    position(5, 1.1),
    'A score-defined entity',
    'The new Orrery geometry has 145 parts, including two counter-rotating rings of petals. Its definition lives in Orbit.mleko.',
  ],
  ...(shorterIntro
    ? [
        [
          'Shifted',
          'New intro',
          position(4, 0.35, shorterIntro),
          'The same score moves',
          'Trimming the intro moved the detected drop from ' +
            position(4) +
            ' to ' +
            position(4, 0, shorterIntro) +
            '. Both the shape and the fade followed it with no edits.',
        ],
      ]
    : []),
  [
    'Grid',
    'Grid',
    '120 BPM',
    'A single beat grid',
    'This draft uses three beats per bar and six bars per phrase. The style timeline reads the same grid. The applied performance remains unchanged during editing.',
  ],
  [
    'Code',
    'Source',
    'Orbit.mleko',
    'The checked draft',
    'This draft changes the member count to 192 and edits the twist and abstraction. Move the caret to a motion statement and choose Scene to pick it on the timeline.',
  ],
  [
    'Phone',
    'Mobile',
    '390 px',
    'The compact editor',
    'Select Motion on the player, then scroll through the key inspector and the two lanes. The preview camera works by touch.',
  ],
];
makeGallery('Orbit', 'Orbit', slides);
