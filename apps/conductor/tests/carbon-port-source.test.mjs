import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { carbonSyntax } from '../src/carbon-editor.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const {carbon}=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const source=read('Port.mleko').toString();
const live=carbon.compile(source);
assert(live.ok,live.message);
const midi=(channel,number,kind='cc')=>({kind,channel,number});
const osc=path=>({kind:'osc',path});
const crlf=text=>text.replaceAll('\n','\r\n');
function checked(text){
  const plan=carbon.check(text);
  assert(plan.ok,plan.message);
  const syntax=carbonSyntax(text);
  assert.equal(syntax.parts.map(t=>t.text).join(''),text);
  const controls=syntax.controls.map(row=>{
    assert.match(text.slice(row.start,row.end),/^control\s*\(/);
    assert.equal(text[row.end-1],')');
    for(const token of [row.type,row.first,row.second].filter(Boolean)){
      assert.equal(text.slice(token.start,token.end),token.text);
      assert(token.start>=row.start&&token.end<=row.end);
    }
    assert.equal(row.protocol,row.type.text==='osc'?'osc':'midi');
    const binding=row.protocol==='midi'?midi(+row.first.text,+row.second.text,row.type.text)
      :osc(JSON.parse(row.first.text));
    return {target:row.target,...binding};
  });
  assert.deepEqual(controls,plan.controls??[]);
  assert.equal(carbon.current,live);
  return syntax;
}

test('A complete Port score retains control order, quoted OSC tokens and all visual patches',()=>{
  const text='\ufeff# 🎛  control(mix.play, by: note(2, 20))\r\n'+crlf(source);
  const syntax=checked(text);
  assert.equal(syntax.projections.length,live.projections.length);
  assert.equal(syntax.routes.length,live.routes.length);
  assert.equal(syntax.controls.length,live.controls.length);
  for(const {target,kind,...address} of live.controls){
    assert.equal(syntax.setControl(target,kind==='osc'?'osc':'midi',{kind,...address}),text);
  }
  const changed=syntax.setControl('mix.play','osc',osc('/desk/TRIGGER-1'));
  assert.equal(changed,text.replace('osc("/port/play")','osc("/desk/TRIGGER-1")'));
  const other=checked(changed).setControl('mix.play','midi',midi(14,101));
  assert.equal(other,changed.replace('note(1, 46)','cc(14, 101)'));
  const absent=checked(other).setControl('mix.play','osc',null);
  assert.equal(absent,other.replace('    control(mix.play, by: osc("/desk/TRIGGER-1"))\r\n',''));
  assert.equal(checked(absent).setControl('mix.play','osc',null),absent);
});

test('Adding both protocols then deleting either restores CRLF text and trailing comments exactly',()=>{
  for(const name of ['Carbon','Stage']){
    const text=crlf(read(name+'.mleko').toString().replace('scatter: 0.57)','scatter: 0.57)  # close the cycle')
      .replace('dusk.hit, depth: 0.92)','dusk.hit, depth: 0.92)  # keep this sparkle'));
    const a=checked(text).setControl('dusk.cue3','osc',osc('/cue/r_3'));
    assert.match(a,/# (?:close the cycle|keep this sparkle)\r\n    control\(dusk\.cue3, by: osc\("\/cue\/r_3"\)\)\r\n/);
    const b=checked(a).setControl('dusk.cue3','midi',midi(16,127,'note'));
    assert.equal(b,a.replace('osc("/cue/r_3"))','osc("/cue/r_3"))\r\n    control(dusk.cue3, by: note(16, 127))'));
    const tree=checked(b);
    assert.equal(tree.setControl('dusk.cue3','midi',null),a);
    const c=tree.setControl('dusk.cue3','osc',null);
    assert.equal(checked(c).setControl('dusk.cue3','midi',null),text);
  }
});

test('Reassignments ignore title decoys and preserve inline comments within a split binding',()=>{
  const text=crlf(read('Carbon.mleko').toString().replace('"Carbon"','"💡 control(cc.play, by: cc(1, 93))"')
    .replaceAll('dawn','cc').replaceAll('dusk','control')
    .replace('    # The last',`    control(cc. # leave the target
      play, by: cc(1, # note(2, 41)
        93))  # cc(1, 93)
    control ( control . play, by: osc( # /fake
        "/Second/Key")) # trailing
    control(cc.play, by: osc("/First/Key"))
    # The last`));
  const first=checked(text);
  assert.deepEqual(first.decks.map(x=>x.name),['cc','control']);
  assert.equal(first.controls.length,3);
  const changed=first.setControl('cc.play','midi',midi(3,10,'note'));
  assert.equal(changed,text.replace('play, by: cc(1, #','play, by: note(3, #').replace('93))  #','10))  #'));
  const updated=checked(changed).setControl('control.play','osc',osc('/B-new/PLAY'));
  assert.equal(updated,changed.replace('"/Second/Key"','"/B-new/PLAY"'));
  const removed=checked(updated).setControl('cc.play','midi',null);
  for(const comment of ['# leave the target','# note(2, 41)','# cc(1, 93)','# /fake','# trailing'])
    assert(removed.includes(comment));
  assert.equal(checked(removed).controls.length,2);
  assert(!removed.replaceAll('\r\n','').includes('\n'));
});

test('The editor rejects unsafe or malformed controller addresses before source insertion',()=>{
  const tree=checked(source);
  for(const target of ['mix','x.y.z','dawn.cue1)','dusk.play #','a.)\ncontrol(x.b','a..b','2.x']){
    assert.throws(()=>tree.setControl(target,'osc',osc('/stage')),/target/i);
  }
  for(const binding of [osc('/x'),midi(0,0),midi(17,0),midi(1,128),midi(1,-1),midi(1,1.1),
    midi(1,0,'program'),midi('1',3),midi(2,'3'),midi(2,Infinity),midi(NaN,1)]){
    assert.throws(()=>tree.setControl('mix.play','midi',binding),/MIDI/);
  }
  for(const path of [null,2,'','/','bad','//bad','/foo/','/a//b','/a*','/b?','/bad.path','/bad#',
      '/space here','/is\\bad','/a[1]','/noté','/a\nb','/" ))','/'+'a'.repeat(64)]){
    assert.throws(()=>tree.setControl('mix.play','osc',osc(path)),/OSC/);
  }
  assert.throws(()=>tree.setControl('mix.play','osc',midi(1,30)),/OSC/);
  checked(tree.setControl('mix.play','osc',osc('/'+'x'.repeat(63))));
  // Syntactically safe, semantically conflicting inputs are checked by Blood.
  const collision=tree.setControl('mix.play','osc',osc('/port/main'));
  assert.match(carbon.check(collision).message,/already bound/);
  assert.equal(carbon.current,live);
});
