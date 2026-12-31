import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {carbonSyntax} from '../src/carbon-editor.mjs';
import {makeEngine} from '../src/engine.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const {carbon}=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const score=read('Stems.mleko').toString();
function check(text){
  const draft=carbon.check(text);
  assert(draft.ok,draft.message);
  return draft;
}

test('Stem controls follow deck declarations regardless of role order or clock direction',()=>{
  const syntax=carbonSyntax(score);
  assert.equal(syntax.stems.filter(Boolean).length,8);
  assert.equal(syntax.sidechains.filter(Boolean).length,2);
  assert.deepEqual(syntax.routes.map(s=>s.kind),['duck','duck','echo','echo']);
  const flipped=syntax.setMaster('dusk','dawn');
  const before=check(flipped);
  const after=carbonSyntax(flipped).setStem(3,{motion:'none',depth:0,gain:.25,mute:true,solo:false});
  assert(after.includes('stem(dawn.harmony, gain: 0.25, motion: none, depth: 0, mute: true, solo: false)'));
  const changed=check(after);
  assert.equal(changed.master,1);
  assert.deepEqual(changed.stems[3],{...before.stems[3],motion:'none',depth:0,gain:.25,mute:true});
  for(const k of ['transition','lock','timbre','routes','harmony','phrase','keys'])
    assert.deepEqual(changed[k],before[k]);
  assert.deepEqual(changed.stems.slice(4),before.stems.slice(4));
});

test('Partial scores can add a role and connect, edit and remove a sidechain independently',()=>{
  const free=read('Carbon.mleko').toString();
  assert.equal(carbonSyntax(free).setStem(2),free);
  const old=read('Lock.mleko').toString().replaceAll('\n','\r\n');
  const first=carbonSyntax(old).setStem(7,{solo:true});
  assert.equal(check(first).stems[7].motion,'threads');
  assert.equal(carbonSyntax(first).setSidechain(7,5),first);
  const next=carbonSyntax(first).setStem(1,{depth:.7});
  const third=carbonSyntax(next).setStem(0);
  const linked=carbonSyntax(third).setSidechain(7,1);
  assert(!/(^|[^\r])\n/.test(linked));
  assert.equal(check(linked).stems[7].by,1);
  assert.equal(carbonSyntax(linked).setSidechain(7,7),linked);
  const edited=carbonSyntax(linked).setSidechain(7,0,.65);
  assert.equal(check(edited).stems[7].by,0);
  assert.equal(check(edited).stems[7].duck,.65);
  assert.equal(carbonSyntax(edited).setSidechain(7,-1),third);
});

test('Stem and sidechain edits retain comments, Unicode, other roles and exact source formatting',()=>{
  const custom=score.replace('"Carbon"','"🎛 stem(fake)"').replaceAll('dawn','stem')
    .replace('stem(stem.vocals, gain: 1','stem(stem.vocals, gain: # stem(fake)\n      1')
    .replace('by: stem.vocals','by: stem. # Sidechain from A\n      vocals');
  const s=carbonSyntax(custom);
  assert.equal(s.parts.map(t=>t.text).join(''),custom);
  assert.equal(s.parts.find(t=>t.start===s.stems[0].start).kind,'command');
  assert.equal(s.parts.find(t=>t.start===s.sidechains[7].start).kind,'command');
  const gain=s.setStem(0,{gain:.44});
  assert.equal(gain,custom.replace('      1, motion: veil','      0.44, motion: veil'));
  const edited=carbonSyntax(gain).setSidechain(7,2);
  assert.equal(edited,gain.replace('      vocals, depth','      bass, depth'));
  assert.equal(check(edited).stems[7].by,2);
  const unlinked=carbonSyntax(edited).setSidechain(7,-1);
  assert(unlinked.includes('# Sidechain from A'));
  assert.equal(check(unlinked).stems[7].by,-1);
  assert.equal(check(unlinked).stems[3].by,4);
});

test('Invalid drafts keep the previous performance and unfinished stem syntax stays lossless',()=>{
  const active=carbon.compile(score);
  assert(active.ok);
  const s=carbonSyntax(score);
  for(const text of [s.setStem(4,{gain:2}),s.setStem(1,{motion:'mist'}),s.setSidechain(7,2,3),score+'\n stem(']){
    assert(!carbon.check(text).ok);
    assert.equal(carbonSyntax(text).parts.map(t=>t.text).join(''),text);
    assert.equal(carbon.current,active);
  }
});
