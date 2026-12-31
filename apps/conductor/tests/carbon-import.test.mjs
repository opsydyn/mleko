import test from 'node:test';
import assert from 'node:assert/strict';
import {createCarbonImports} from '../src/carbon-import.mjs';
import {createScoreMonitor} from '../src/carbon-monitor.mjs';

function fixture(){
  const decks=[0,1].map(i=>({
    buffer:{length:48000,numberOfChannels:i+1},
    bars:new Float32Array(20),
    scan:{gridFor:()=>({})}
  }));
  const busy=[false,false],changes=[];
  const jobs=createCarbonImports(decks,busy,()=>changes.push([...busy]));
  return {decks,busy,jobs,changes};
}

test('one decode per deck, one waiting job, latest recording wins even on a stale error',async()=>{
  const {jobs,busy,changes}=fixture();
  const gate=Promise.withResolvers();
  let started=0;
  const old=jobs.queue(0,async current=>{
    started++;
    assert.ok(current());
    await gate.promise;
    assert.ok(!current());
    throw Error('late decode failure');
  });
  await Promise.resolve();
  assert.ok(jobs.stats[0].active);
  const waiting=Array.from({length:24},()=>jobs.queue(0,()=>{started++;return true;}));
  const last=jobs.queue(0,()=>{started++;return true;});
  assert.deepEqual(await Promise.all(waiting),Array(24).fill(false));
  assert.equal(started,1);
  assert.deepEqual(jobs.stats[0],{active:true,queued:true,superseded:25,completed:0});
  // Do not serialize deck B behind a non-abortable decode on A.
  assert.equal(await jobs.queue(1,()=>true),true);
  assert.deepEqual(busy,[true,false]);
  gate.resolve();
  assert.equal(await old,false);
  assert.equal(await last,true);
  assert.equal(started,2);
  assert.deepEqual(changes,[[true,false],[true,true],[true,false],[false,false]]);
  assert.deepEqual(jobs.stats[0],{active:false,queued:false,superseded:25,completed:1});
});

test('same-turn drops coalesce, current errors clear busy, teardown cancels active and queued work',async()=>{
  const {jobs,busy}=fixture();
  const skipped=jobs.queue(0,()=>assert.fail('coalesced read'));
  await assert.rejects(jobs.queue(0,()=>{throw Error('decode failed');}),/decode failed/);
  assert.equal(await skipped,false);
  assert.equal(busy[0],false);
  const gate=Promise.withResolvers();
  const active=jobs.queue(0,async current=>{
    await gate.promise;
    assert.ok(!current());
    return true;
  });
  await Promise.resolve();
  const waiting=jobs.queue(0,()=>assert.fail('started after teardown'));
  jobs.dispose();
  gate.resolve();
  assert.deepEqual(await Promise.all([active,waiting]),[false,false]);
  assert.equal(await jobs.queue(1,()=>assert.fail('new job after teardown')),false);
  assert.deepEqual(busy,[false,false]);
});

function rehearsal(){
  const {decks,busy,jobs}=fixture();
  const events=[];
  const split={pcmBytes:48000*2*3*4,levels:new Float32Array(400)};
  decks[1].split=split;
  let gate;
  const player={
    play:async()=>events.push('play'),
    setParts:(index,parts)=>{assert.equal(index,0);assert.equal(parts,split);events.push('layers');},
    pause:()=>events.push('stop'),
    dispose:()=>events.push('dispose'),
    configure:()=>events.push('configure')
  };
  const transport={
    state:i=>({playing:i===1}),
    pause:()=>events.push('hold'),
    audition:()=>player,
    play:async i=>events.push('resume '+i)
  };
  const monitor=createScoreMonitor({
    transport,decks,busy,engine:{carbon:{}},notify:msg=>assert.fail(msg),
    prepareStems:(i,d,preview)=>jobs.queue(i,async current=>{
      if(gate)await gate.promise;
      return current() && preview() && split;
    },'preview')
  });
  return {decks,events,monitor,jobs,split,block:()=>gate=Promise.withResolvers()};
}

test('closing during stem preparation never starts a stale audition or modifies an unsplit deck',async()=>{
  const {decks,events,monitor,jobs,block}=rehearsal();
  const gate=block(),pending=monitor.start({decks:[{},{}],stems:[]});
  await Promise.resolve();
  assert.equal(jobs.kind(0),'preview');
  monitor.stop();
  gate.resolve();
  await pending;
  assert.equal(monitor.activePlan,undefined);
  assert.equal(decks[0].split,undefined);
  assert.deepEqual(events,[]);
  assert.equal(jobs.stats[0].completed,0);
});

test('temporary stem memory belongs to audition only and pagehide does not restart a transport',async()=>{
  const {decks,events,monitor,jobs,split}=rehearsal();
  const plan={decks:[{},{}],stems:[]};
  const initial=jobs.memory();
  assert.equal(initial.sourceBytes,3*48000*4);
  assert.equal(initial.stemBytes,split.pcmBytes);
  assert.equal(initial.envelopeBytes,split.levels.byteLength);
  assert.equal(initial.waveformBytes,160);
  assert.equal(initial.totalBytes,initial.sourceBytes+initial.stemBytes+initial.envelopeBytes+160);
  await monitor.start(plan);
  monitor.update({...plan});
  assert.equal(decks[0].split,undefined);
  assert.equal(jobs.memory(monitor.splits).stemBytes,2*split.pcmBytes);
  monitor.stop();
  assert.deepEqual(jobs.memory(monitor.splits),initial);
  assert.deepEqual(events,['hold','layers','play','configure','stop','dispose','resume 1']);
  events.length=0;
  await monitor.start(plan);
  monitor.stop(false);
  monitor.stop();
  assert.deepEqual(events,['hold','layers','play','stop','dispose']);
});
