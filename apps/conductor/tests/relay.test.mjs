import test from 'node:test';
import assert from 'node:assert/strict';
import {Relay} from '../synapse/relay/session.mjs';
import {provider} from '../synapse/relay/providers.mjs';
import {readTrace} from '../synapse/model.mjs';
import {setImmediate as flush} from 'node:timers/promises';

function fixture(timeout){
  const calls=[];
  const relay=new Relay(['One','Two'].map(name=>({name,label:name,step(job){
    return new Promise((resolve,reject)=>calls.push({...job,resolve,reject}));
  }})),timeout);
  const state=name=>relay.snapshot().workers.find(a=>a.name===name);
  const send=(action,agent='One',extra={})=>relay.command({action,agent,revision:state(agent).revision,...extra});
  send('assign','One',{prompt:'private brief'});
  return {calls,relay,state,send};
}
test('Relay waits for checkpoint, transfers prior work, and rejects stale commands',async()=>{
  const {calls,relay,state,send}=fixture();
  const old=state('One').revision;
  calls[0].progress(.6);calls[0].progress(.1);
  assert.ok(state('One').progress>.19);
  send('pause');
  assert.equal(state('One').state,'Pausing');
  assert.throws(()=>send('cancel','One',{revision:old}));
  calls[0].resolve('private outline');await flush();
  assert.equal(state('One').state,'Paused');
  assert.equal(calls.length,1);
  send('resume');
  assert.throws(()=>send('redirect','One',{target:'Two',targetRevision:2}));
  send('redirect','One',{target:'Two',targetRevision:0});
  assert.equal(calls[1].signal.aborted,true);
  assert.deepEqual(calls[2].outputs,['private outline']);
  calls[1].resolve('stale');await flush();
  assert.equal(state('One').state,'Idle');
  calls[2].resolve('private draft');await flush();
  calls[3].resolve('private final');await flush();
  assert.equal(state('Two').result,'private final');
  assert.equal(state('Two').id,1);
  assert.throws(()=>send('assign','Two',{prompt:'another'}));
  send('release','Two');
  assert.ok(!JSON.stringify(relay.snapshot()).includes('private'));
  assert.ok(readTrace(relay.trace.serialize()).rows.some(r=>r.type==='handoff'));
});
test('Relay retries failures without exposing errors or accepting cancelled results',async()=>{
  const {calls,relay,state,send}=fixture();
  calls[0].reject(Error('private'));await flush();
  assert.equal(state('One').state,'Failed');
  send('resume');send('cancel');
  calls[1].resolve('private');await flush();
  assert.equal(state('One').state,'Idle');
  assert.ok(!JSON.stringify(relay.snapshot()).includes('private'));
  assert.throws(()=>send('assign','One',{prompt:' '}));
  assert.throws(()=>send('exec'));
});
test('Relay aborts timed out calls even if a custom adapter ignores the signal',async()=>{
  const {calls,state}=fixture(10);
  await new Promise(resolve=>setTimeout(resolve,35));
  assert.equal(state('One').state,'Failed');
  assert.ok(calls[0].signal.aborted);
});
test('Relay requires secure provider transports and configured secrets',()=>{
  const opt={name:'One',model:'test',kind:'openai'};
  assert.throws(()=>provider({...opt,url:'http://example.org'}));
  assert.throws(()=>provider({...opt,keyEnv:'SYNAPSE_MISSING_TEST_KEY'}));
  assert.throws(()=>provider({...opt,url:'https://example.org/?key=x'}));
});
test('Agent protocol handles split UTF-8 and rejects control records or duplicate results',async()=>{
  const {readAgent}=await import('../synapse/relay/providers.mjs');
  const chunks=Buffer.from('{"type":"progress","value":0.5}\r\n{"type":"result","text":"Moiré"}');
  const seen=[];
  assert.equal(await readAgent([chunks.subarray(0,-3),chunks.subarray(-3)],n=>seen.push(n)),'Moiré');
  assert.deepEqual(seen,[.5]);
  await assert.rejects(readAgent([Buffer.from('{"type":"assign"}')],()=>{}));
  await assert.rejects(readAgent([chunks,Buffer.from('\n'),chunks],()=>{}));
});
