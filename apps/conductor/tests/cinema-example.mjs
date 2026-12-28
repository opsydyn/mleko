// Verify a clean, immediately playable example and its delivered soundtrack.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonSession} from '../src/carbon-session.mjs';
import {createCinemaScene} from '../src/carbon-cinema.mjs';
import {createDuplexReader} from '../src/carbon-duplex.mjs';
const load=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(load('dist/mleko.wasm'),{events:[],kicks:[]});
const report=JSON.parse(load('evidence/conductor-cinema-player.json'));
const example='evidence/ConductorCinemaRecorded.mleko';
const score=load(example).toString();
const data=await createCarbonSession(engine.carbon.check,null).unpack(new Blob([load(example+'-session')]));
assert.equal(data.source,score);
assert.equal(data.sync.source,load('Cinema.mleko').toString());
assert.equal(data.sync.cinema.score,score);
assert.equal(data.takeInfo.frames,report.movie.audioFrames);
const hash=createHash('sha256');
for await(const chunk of data.take.stream())hash.update(chunk);
assert.equal(hash.digest('hex'),report.wavSHA256);
const clock=engine.sync.video(data.takeInfo.frames,data.takeInfo.sampleRate);
const reader=createDuplexReader(engine,data.sync,data.takeInfo.frames);
const scene=createCinemaScene(data.sync.cinema,engine.carbon.projectionTargets);
assert.equal(clock.count,report.movie.frames);
for(let i=0;i<clock.count;i++){
  const frame=reader(clock.at(i).sample);
  const projected=scene(frame);
  assert(Number.isFinite(projected.sample.a.beat));
  for(const target of engine.carbon.projectionTargets){
    if(target in frame.values)assert.equal(projected.params[target],frame.values[target]);
  }
}
console.log('Verified archived stereo and score,',clock.count,'pictures,',data.sync.cinema.rows.length/24,'stage measurements,',data.sync.moves.length/3,'moves');
