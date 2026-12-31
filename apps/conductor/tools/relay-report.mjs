import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { makeGallery } from './screenshot-gallery.mjs';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const evidence = JSON.parse(readFileSync('evidence/adaptive.json'));
assert(
  evidence.sourceToSelection &&
    evidence.gridRoundTrip &&
    evidence.dragKeepsAnchor &&
    evidence.zipRoundTrip
);
assert.equal(evidence.browserErrors.length + evidence.network.length, 0);
const { initial, shorterIntro } = evidence;
const when = (idx, grid = initial) => grid.entries[idx].time.toFixed(3) + ' s';
const slides = [
  [
    'Phrase',
    'Phrase',
    when(3),
    'One phrase in',
    'Relay groups four beats into each bar and four bars into a phrase. The selected key opens the bloom 16 beats after beat zero.',
  ],
  [
    'Lead',
    'Lead-in',
    when(4),
    'Four beats before',
    'A diamond marks a section anchor. This key pulls back the colour four beats before the first drop. Hold keeps that mix in place until impact.',
  ],
  [
    'Drop',
    'Impact',
    when(5),
    'The first drop',
    'The original score puts 80% of the mix into Metal and 20% into Techno on the detected impact. The lead-in and drop share the same anchor.',
  ],
  ...(shorterIntro
    ? [
        [
          'Shifted',
          'Shorter intro',
          when(4, shorterIntro),
          'The same score moves',
          'After trimming the intro, the detected drop moved from ' +
            when(5) +
            ' to ' +
            when(5, shorterIntro) +
            '. The same four-beat lead now starts at ' +
            when(4, shorterIntro) +
            '. No score edits were needed.',
        ],
      ]
    : []),
  [
    'Source',
    'Source',
    'Relay.mleko',
    'Edit either way',
    'This draft changes the lead to eight beats and locks the tempo at 120 BPM. Put the caret on a mix and choose Blends to select the matching key.',
  ],
  [
    'Meter',
    'Grid',
    '120 BPM',
    'A different meter',
    'The editor now groups three beats per bar and six bars per phrase. With beat zero at the start, the first phrase ends at nine seconds. The stage shows the draft.',
  ],
  [
    'Phone',
    'Mobile',
    '390 px',
    'A compact editor',
    'Open Timeline and use Beat grid to correct pulse alignment. Scroll down to edit keys. Preview on stage reveals the performance.',
  ],
];
makeGallery('Relay', 'Relay', slides);
