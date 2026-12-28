// Re-scan temporary muted regions of the existing stereo recording.
// No samples are written, transmitted or played. Authored kick positions
// are used only to place the edits and measure the resulting detections.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scanDemo} from './scan-demo.mjs';

const {source,project,compile,engine,channels,analyse,sampleRate} = await scanDemo('Rest.mleko');
const plan = compile(source);
const policy = plan.rest;
assert.equal(policy.band,'all');
const kickOnly = engine.check(source.replace('band: all','band: kick'),project);
assert(kickOnly.ok);
const metadata = JSON.parse(readFileSync(new URL('../assets/track.json',import.meta.url)));
const original = await analyse(channels);
const baseline = engine.rests();
assert(baseline.length > 0);
assert.strictEqual(baseline,engine.rests());
for (const gap of baseline) {
  assert(gap.historyTimes.includes(gap.sourceTime));
  assert(gap.historyTimes.every(t=>t>=0 && t<gap.time));
  assert(gap.confidence>=policy.threshold && gap.observed<gap.expected);
}
const {kicks,sr} = metadata;
const positions = kicks.slice(policy.history*policy.cycle).map(([frame])=>frame/sr);
const near = (gaps,t) => gaps.find(gap=>Math.abs(gap.time-t)<0.08);
const cases = [];
// The shorter window leaves an abrupt rising edge closer to the missing
// attack. Report misses for it and for the more selective kick-only mode.
for (const [before,after] of [[0.08,0.16],[0.105,0.108]]) {
  const trials = [];
  for (const expectedTime of positions) {
    const left = Math.round((expectedTime-before)*sampleRate);
    const right = Math.round((expectedTime+after)*sampleRate);
    await analyse(channels.map(channel=>channel.slice().fill(0,left,right)));
    const gaps = engine.rests();
    const gap = near(gaps,expectedTime);
    const kick = near(engine.rests(kickOnly),expectedTime);
    assert.strictEqual(plan,engine.current);
    trials.push({
      expectedTime, alreadyFlagged:Boolean(near(baseline,expectedTime)),
      detected:gap?.band ?? null, kickDetected:Boolean(kick),
      errorMs:gap ? 1000*(gap.time-expectedTime) : null,
      confidence:gap?.confidence ?? null,
      otherNewSlots:gaps.filter(row=>row!==gap &&
        !baseline.some(b=>b.gridBeat===row.gridBeat)).map(row=>row.gridBeat),
    });
  }
  const detected = trials.filter(x=>x.detected);
  const fresh = trials.filter(x=>!x.alreadyFlagged);
  const summary = {
    before,after,total:trials.length,detected:detected.length,
    fresh:fresh.length,freshDetected:fresh.filter(x=>x.detected).length,
    kickOnly:trials.filter(x=>x.kickDetected).length,
    otherNewSlots:trials.reduce((n,x)=>n+x.otherNewSlots.length,0),
    maxErrorMs:Math.max(...detected.map(x=>Math.abs(x.errorMs))),
  };
  assert(summary.fresh>0 && summary.freshDetected>=0.75*summary.fresh);
  assert(summary.maxErrorMs<60);
  cases.push({summary,trials});
}
await analyse([new Float32Array(sampleRate*15)]);
assert.deepEqual(engine.rests(),[]);
engine.setStructure(original);
assert.strictEqual(engine.rests(),baseline);
console.log(JSON.stringify({
  recording:'assets/loop.mp3',policy,grid:original.grid,
  baseline,cases,silent:true,restored:true,
},null,2));
