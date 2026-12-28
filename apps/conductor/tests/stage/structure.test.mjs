import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../../src/engine.mjs';
import { detectStructure } from '../../src/choreography/structure.mjs';

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url));
const surge = read('Surge.mleko').toString();
const rush = read('examples/Rush.mleko').toString();
const setup = async (source = surge) => {
  const e = await makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
  const score = e.compile(source);
  assert.ok(score.ok, score.message);
  return e;
};
const sr = 48000;
const pcm = (left, right = left) => ({
  length: left.length,
  numberOfChannels: left === right ? 1 : 2,
  sampleRate: sr,
  getChannelData: (i) => (i ? right : left),
});
const wave = (duration, f) => {
  const out = new Float32Array(Math.round(duration * sr));
  for (let i = 0; i < out.length; i++) out[i] = f(i / sr);
  return out;
};
const tone = (t, f) => Math.sin(2 * Math.PI * f * t);
const kinds = (events) => events.map((e) => e.kind);
const near = (a, b, epsilon = 1e-6) =>
  assert.ok(Math.abs(a - b) < epsilon, a + ' expected ' + b);
const at = (e, time, beat = time * 2) => e.swarm(beat, 0, -1, { time });
function song(delay = 0) {
  return wave(21 + delay, (time) => {
    const t = time - delay;
    const hats = 0.1 * Math.exp(-(t % 0.25) * 40) * tone(t, 6100);
    const bass = 0.45 * Math.exp(-(t % 0.5) * 7) * tone(t, 75) + 0.13 * tone(t, 52);
    const rise = t < 10 ? Math.max(0, (t - 4) / 6) : 0;
    return (
      0.04 * tone(time, 370) +
      (t >= 0 ? hats * (0.3 + rise ** 2 * 3) : 0) +
      (t >= 10 && t < 16 ? bass + hats : 0)
    );
  });
}

test('actual Blood PCM levels find a rising top end, bass impact and sustained release', async () => {
  const e = await setup();
  const audio = song();
  const map = await e.scan(pcm(audio));
  e.setStructure(map);
  assert.deepEqual(kinds(e.sections), ['buildup', 'drop', 'breakdown']);
  const [rise, hit, breakdown] = e.sections;
  near(rise.time, 4, 1.0);
  near(rise.end, hit.time);
  near(hit.time, 10, 0.06);
  near(breakdown.time, 16, 0.06);
  near(hit.bpm, 120, 1);
  assert.ok(map.energy[120] > map.energy[10]);
  assert.ok(e.sections.every((e) => e.confidence >= 0.6 && e.confidence <= 1));
  assert.ok(at(e, 9.9).cue.abstract > at(e, 6.1).cue.abstract);
  assert.equal(at(e, 10.05).cue.kind, 'explode');
  assert.equal(at(e, 16.99).cue.kind, 'hold');
  assert.ok(at(e, 16.99).cue.abstract > 0.99);

  // The same scan drives the real style VM, including the breakdown that
  // is absent from the bundled excerpt. No hand-inserted section markers.
  const source = read('Cascade.mleko').toString();
  const files = Object.fromEntries(
    ['Ice', 'Spectrum', 'Taffeta'].map((name) => [
      name + '.mleko',
      read(name + '.mleko').toString(),
    ])
  );
  const plan = e.compile(source, { filename: 'Cascade.mleko', files });
  assert.ok(plan.ok, plan.message);
  assert.deepEqual(kinds(e.styleSections()), ['buildup', 'drop', 'breakdown']);
  const weights = { other: 0, trance: 0, techno: 1, metal: 0 };
  assert.ok(e.blendAt(hit.time, weights).metal >= 0.648);
  const midBreak = breakdown.time + 1.5;
  assert.ok(e.blendAt(midBreak, weights).other >= 0.72);
  assert.ok(e.blendAt(rise.time + 3, weights).trance > 0.5);
});

test('the same gestures follow shifted, much quieter, phase-inverted stereo PCM', async () => {
  const e = await setup();
  const l = song(3).map((x) => x / 14);
  e.setStructure(
    await e.scan(
      pcm(
        l,
        l.map((x) => -x)
      )
    )
  );
  assert.deepEqual(kinds(e.sections), ['buildup', 'drop', 'breakdown']);
  near(e.sections[1].time, 13, 0.05);
  near(e.sections[2].time, 19, 0.05);
});

test('constant-level bass swaps count, and one hit, tiny clips, silence and steady clicks do not', async () => {
  const e = await setup();
  const swap = wave(16, (t) => tone(t, t >= 5 && t < 11 ? 60 : 1000) * 0.2);
  e.setStructure(await e.scan(pcm(swap)));
  assert.deepEqual(kinds(e.sections), ['drop', 'breakdown']);
  near(e.sections[0].time, 5, 0.06);
  near(e.sections[1].time, 11, 0.06);
  const cases = [
    new Float32Array(20),
    new Float32Array(6 * sr),
    wave(8, (t) => 0.04 * tone(t, 360) + (t >= 4 && t < 4.12 ? 0.76 * tone(t, 80) : 0)),
  ];
  for (const bpm of [60, 70, 80, 90, 110, 125, 134, 145, 171])
    cases.push(wave(13, (t) => 0.5 * Math.exp(-(t % (60 / bpm)) * 28) * tone(t, 75)));
  for (const data of cases) {
    const map = await e.scan(pcm(data));
    e.setStructure(map);
    assert.deepEqual(e.sections, []);
    assert.equal(at(e, 2).source.model.name, 'Luna');
    assert.equal(at(e, 2).cue.section, null);
    assert.ok(Number.isFinite(at(e, 0).cue.abstract));
  }
});

test('the scout leaves previously filled pads, last kick, sample cuts and live tempo alone', async () => {
  const e = await setup();
  const l = song();
  e.beginInput(l.length);
  for (let i = 0; i < sr * 4; i += 480) {
    const hop = l.subarray(i, i + 480);
    e.analyse(hop, hop, i);
  }
  assert.ok(e.listening[4] > 0);
  const before = [
    e.listening.slice(),
    e.slots.slice(),
    e.frame(sr * 4).slice(),
    e.pluck(0, sr * 4),
  ];
  await e.scan(pcm(l));
  assert.deepEqual([e.listening, e.slots, e.frame(sr * 4), e.pluck(0, sr * 4)], before);
  assert.equal(e.sections.length, 0);
  await assert.rejects(e.scan({ ...pcm(l), sampleRate: 44100 }), /48 kHz/);
});

const changes = {
  duration: 24,
  energy: new Float32Array(240).fill(0.5),
  events: [
    { kind: 'buildup', time: 2, end: 8, confidence: 0.87, bpm: 120 },
    { kind: 'drop', time: 8, confidence: 0.95, bpm: 100 },
    { kind: 'breakdown', time: 14, confidence: 0.78, bpm: 150 },
  ],
};

test('event time selects the branch, local tempo sets durations and actors carry over through seeks', async () => {
  const e = await setup();
  e.setStructure(changes);
  near(at(e, 0).cue.abstract, 0.1);
  near(at(e, 3).phase, 0.5);
  near(at(e, 5).cue.controls.tension, 0.5);
  near(at(e, 8).cue.controls.strength, 0.95);
  near(at(e, 8 - 1e-7).cue.abstract, at(e, 8).cue.abstract);
  const flying = at(e, 8.15);
  assert.equal(flying.source.model.name, 'Aurelia');
  near(flying.cue.over, 0.3);
  near(flying.flight, 0.875);
  assert.equal(flying.cue.count, 144);
  assert.equal(at(e, 9.8).target.model.name, 'Iris');
  near(at(e, 9.8).flight, 0.5);
  assert.equal(at(e, 13.7).source.model.name, 'Iris');
  near(at(e, 14.8).cue.abstract, 1);
  assert.equal(at(e, 18).source.model.name, 'Luna');
  assert.deepEqual(at(e, 8.15, 942), flying);
  assert.deepEqual(at(e, 0).cue.section, null);
});

test('compressed phrases land before the next change, even when the song opens with a drop', async () => {
  const e = await setup();
  e.setStructure({
    ...changes,
    events: [
      { ...changes.events[1], time: 0 },
      { ...changes.events[2], time: 2 },
    ],
  });
  assert.equal(at(e, 0).source.model.name, 'Luna');
  near(at(e, 0.0625).flight, 0.875);
  near(at(e, 1.99).flight, 0);
  assert.equal(at(e, 2).source.model.name, 'Iris');
  assert.equal(at(e, 2).cue.section.kind, 'breakdown');
  e.setStructure(null);
  assert.equal(at(e, 8).source.model.name, 'Luna');
  assert.equal(e.sections.length, 0);
});

test('edits re-map cached events, can omit handlers and can change sensitivity without a rescan', async () => {
  const e = await setup();
  e.setStructure(changes);
  assert.ok(e.compile(rush).ok);
  assert.equal(at(e, 8).cue.kind, 'morph');
  assert.equal(at(e, 14).cue.kind, 'explode');
  assert.equal(at(e, 14).cue.count, 84);
  const selective = rush.replace(/    on buildup[^]*?(?=    on drop)/, '');
  assert.ok(e.compile(selective).ok);
  assert.deepEqual(kinds(e.sections), ['drop', 'breakdown']);
  assert.ok(e.compile(surge.replace('sensitivity: 1,', 'sensitivity: 0.7,')).ok);
  assert.deepEqual(kinds(e.sections), ['buildup', 'drop']);
  assert.ok(e.compile(read('Veil.mleko').toString()).ok);
  assert.equal(e.sections.length, 0);
  assert.equal(at(e, 0, 4).cue.kind, 'morph');
  assert.ok(e.compile(surge).ok);
  assert.equal(e.sections.length, 3);
});

test('invalid reactive scores keep the prior plan and report a source location', async () => {
  const e = await setup();
  e.setStructure(changes);
  const before = at(e, 8.1);
  const score = e.current;
  for (const [source, reason] of [
    [surge.replace('on drop', 'on chorus'), /buildup, drop or breakdown/],
    [surge.replace('on drop', 'on buildup'), /Duplicate/],
    [surge.replace('on drop', 'hold(2beat) on drop'), /separate/],
    [surge.replace('on drop', 'on drop {} on drop'), /needs a cue/],
    [
      surge.replace('on buildup', 'hold(1beat) on buildup').replace('sensitivity: 1,', ''),
      /separate/,
    ],
    [surge.replace('sensitivity: 1,', 'loop: true,'), /Remove loop/],
    [surge.replace('sensitivity: 1,', 'sensitivity: 1.7,'), /1.5/],
    [surge.replace('into: sparks', 'into: missing'), /Entity/],
    [surge.replace('reassemble(flower, over: 2beat', 'hold(2beat'), /reassemble/],
    [surge.replace('on drop {', 'on drop { hold(1ms)'), /beat/],
    [surge.replace('on drop {', 'on drop {' + ' hold(1beat)'.repeat(64)), /64 cues/],
  ]) {
    const result = e.compile(source);
    assert.equal(result.ok, false);
    assert.match(result.message, reason);
    assert.ok(result.line > 1 && result.column > 0 && result.offset > 0);
    assert.equal(e.current, score);
    assert.deepEqual(at(e, 8.1), before);
  }
});

test('a sustained drum acceleration alone can drive a buildup, a short fill cannot', () => {
  const level = new Float32Array(1200).fill(0.2);
  const bpm = new Float32Array(1200).fill(120);
  function pattern(intervals) {
    const hits = new Uint8Array(level.length);
    intervals.forEach((gap, k) => {
      for (let i = k * 200; i < (k + 1) * 200; i += gap) hits[i] = 1;
    });
    return kinds(detectStructure(level, level, level, bpm, hits).events);
  }
  assert.deepEqual(pattern([100, 100, 50, 33, 20, 13]), ['buildup']);
  assert.deepEqual(pattern([50, 50, 50, 25, 50, 50]), []);
});

test('a single-actor score can follow just one type of change and read its strength', async () => {
  const only =
    surge.slice(0, surge.indexOf('    on buildup')) +
    '    on breakdown { hold(2beat, abstract: strength) }\n  }\n' +
    surge.slice(surge.indexOf('  on kick'));
  const e = await setup(only);
  e.setStructure(changes);
  assert.deepEqual(kinds(e.sections), ['breakdown']);
  near(at(e, 16).cue.abstract, 0.78);
  assert.equal(at(e, 16).source.model.name, 'Luna');
});
