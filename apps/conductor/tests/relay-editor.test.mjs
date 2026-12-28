import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {carbonSyntax} from '../src/carbon-editor.mjs';
import {makeEngine} from '../src/engine.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const {carbon:core}=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const demo=read('StemRelay.mleko').toString();
const original=read('Conductor.mleko').toString();
const check=source=>{
  const plan=core.check(source);
  assert(plan.ok,plan.message);
  return plan;
};

test('Relay prepares a bypassed transition without changing scenes, then switches atomically',()=>{
  const prepared=carbonSyntax(original).setRelays(true);
  const plan=check(prepared);
  assert.equal(plan.transition.enabled,false);
  assert.equal(plan.counterpoint.enabled,true);
  assert.deepEqual(plan.relay.map(x=>x.role),['vocals','drums','bass','harmony']);
  assert.equal(carbonSyntax(prepared).setRelays(true),prepared);
  const active=carbonSyntax(prepared).setTransition(true);
  assert.equal(check(active).counterpoint.enabled,false);
  assert.equal(check(active).transition.enabled,true);
  assert.deepEqual(check(active).relay,plan.relay);
  assert.equal(carbonSyntax(active).setCounterpoint(true),prepared);
  const plain=carbonSyntax(active).setRelays(false);
  assert.equal(check(plain).relay,undefined);
  assert.deepEqual(check(plain).transition,check(active).transition);
  assert.equal(carbonSyntax(plain).setRelays(true),active);
  const missing=read('Handoff.mleko').toString();
  assert.equal(carbonSyntax(missing).setRelays(true),missing);
});

test('Relay role edits preserve comments, deck names, CRLF and custom declaration order',()=>{
  const original=demo.replaceAll('dawn','relay').replaceAll('dusk','impact')
    .replace('relay(vocals,','relay(vocals, # relay(bass, mode: auto)\n    ').replaceAll('\n','\r\n');
  const text=carbonSyntax(original).setMaster('impact','relay');
  const syntax=carbonSyntax(text),plan=check(text);
  assert.equal(plan.master,1);
  assert.equal(syntax.parts.map(t=>t.text).join(''),text);
  for(const [index,role] of syntax.roles.entries()){
    const rule=syntax.relays[index];
    assert(text.slice(rule.start,rule.end).startsWith('relay('+role+','));
    assert.equal(syntax.parts.find(t=>t.start===rule.start).kind,'command');
    assert.equal(rule.mode.kind,'value');
    assert.equal(rule.at.kind,'value');
    for(const mode of ['auto','space','impact','blend','fixed']){
      const edit=syntax.setRelay(index,{mode,at:3.25,window:.5,fade:.125});
      assert.equal(edit.slice(0,rule.start),text.slice(0,rule.start));
      assert(edit.endsWith(text.slice(rule.end)));
      const expected=structuredClone(plan.relay);
      expected[index]={role,mode,at:3.25,window:.5,fade:.125};
      assert.deepEqual(check(edit).relay,expected);
      assert(edit.includes('# relay(bass, mode: auto)\r\n'));
    }
  }
  const clear=syntax.setRelays(false);
  assert.equal(check(clear).relay,undefined);
  assert(clear.includes('# relay(bass, mode: auto)\r\n'));
  assert.equal(syntax.setRelay(4,{at:1}),text);
});

test('A shorter handoff changes only overflowing relay times, including fractional boundaries',()=>{
  const syntax=carbonSyntax(demo);
  const old=check(demo).relay;
  const short=check(syntax.setDuration('10')).relay;
  assert.deepEqual(short,old.map(r=>({...r,at:Math.min(r.at,10-r.fade)})));
  assert.deepEqual(check(syntax.setDuration('20')).relay,old);
  const small=carbonSyntax(syntax.setRelay(0,{at:1,fade:.99999999})).setDuration('1');
  assert.equal(check(small).relay[0].at,.00000001);
  assert(check(small).relay.every(r=>r.at+r.fade<=1));
  assert.equal(check(carbonSyntax(syntax.setDuration('1')).setRelays(false)).transition.duration,1);
});
