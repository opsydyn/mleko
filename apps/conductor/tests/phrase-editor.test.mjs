import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {carbonSyntax} from '../src/carbon-editor.mjs';
import {makeEngine} from '../src/engine.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const {carbon:core}=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const lock=read('Lock.mleko').toString();
const example=read('Phrase.mleko').toString();
const preview=text=>{
  const result=core.check(text);
  assert(result.ok,result.message);
  return result;
};

test('Phrase controls opt into matching on locked decks, including implicit enabled defaults',()=>{
  const original=read('Carbon.mleko').toString();
  assert.equal(carbonSyntax(original).setPhrase(true),original);
  assert.equal(carbonSyntax(lock).setPhrase(false),lock);
  const source=lock.replace('enabled: true)','enabled: true) # keep me').replaceAll('\n','\r\n');
  const initial=carbonSyntax(source).setPhrase(true);
  assert(initial.includes('# keep me\r\n    phrase('));
  const plan=preview(initial);
  assert.deepEqual(plan.phrase,{length:16,search:32,confidence:.65,enabled:true,
    weights:{buildup:1,drop:1,breakdown:1},cues:[]});
  const missing=initial.replace('confidence: 0.65, enabled: true','confidence: 0.65');
  assert.equal(carbonSyntax(missing).setPhrase(true),missing);
  const off=carbonSyntax(missing).setPhrase(false);
  assert.equal(preview(off).phrase.enabled,false);
  assert.equal(carbonSyntax(off).setPhrase(true),initial);
  assert.deepEqual(preview(off).lock,plan.lock);
});

test('Phrase fields and pair weights edit only their own tokens despite decoys, comments and deck names',()=>{
  const source=example.replace('"Carbon"','"🪩 cue(a.drop) pair(drop)"')
    .replaceAll('dawn','cue').replaceAll('dusk','phrase')
    .replace('pair(drop, weight: 1)','pair(drop, # pair(buildup, weight: 0)\n      weight: 1)');
  const tokens=carbonSyntax(source);
  assert.equal(tokens.parts.map(t=>t.text).join(''),source);
  assert.equal(tokens.pairs.length,3);
  assert.equal(tokens.cues.length,0);
  assert.equal(tokens.routes.length,4);
  assert.equal(tokens.reactions.length,3);
  const {length,search,confidence}=tokens.phrase;
  const fields=tokens.replace([[length,8],[search,23],[confidence,.8]]);
  assert.equal(fields,source.replace('length: 16beat, search: 32beat, confidence: 0.65',
                                      'length: 8beat, search: 23beat, confidence: 0.8'));
  const weighted=carbonSyntax(fields).setPair('drop',.3);
  assert.equal(weighted,fields.replace('\n      weight: 1)','\n      weight: 0.3)'));
  assert.equal(preview(weighted).phrase.weights.drop,.3);
  const added=carbonSyntax(weighted).addCue('cue','buildup',9);
  assert.deepEqual(preview(added).phrase.cues,[{deck:0,kind:'buildup',beat:9}]);
  assert.equal(carbonSyntax(added).removeCue(0),weighted);
});

test('Manual cues can be inserted, edited, reordered and removed without losing other authored rules',()=>{
  const source=carbonSyntax(lock).setPhrase(true).replaceAll('\n','\r\n');
  const weighted=carbonSyntax(carbonSyntax(source).setPair('drop',.9)).setPair('breakdown',0);
  assert.deepEqual(preview(weighted).phrase.weights,{buildup:1,drop:.9,breakdown:0});
  const one=carbonSyntax(weighted).addCue('dusk','drop',48);
  const two=carbonSyntax(one).addCue('dawn','drop',32);
  const s=carbonSyntax(two),cue=s.cues[0];
  const edited=s.replace([[cue.deck,'dawn'],[cue.section,'buildup'],[cue.at,16]]);
  assert.deepEqual(preview(edited).phrase.cues,[
    {deck:0,kind:'buildup',beat:16},{deck:0,kind:'drop',beat:32}
  ]);
  const switched=carbonSyntax(edited).setMaster('dusk','dawn');
  assert.deepEqual(preview(switched).phrase,preview(edited).phrase);
  const commented=edited.replace('cue(dawn.buildup,','cue(dawn.buildup, # hand cue\r\n  ');
  const removed=carbonSyntax(commented).removeCue(0);
  assert(removed.includes('# hand cue\r\n'));
  assert.deepEqual(preview(removed).phrase.cues,[{deck:0,kind:'drop',beat:32}]);
  assert.equal(carbonSyntax(two).removeCue(1),one);
  assert.equal(carbonSyntax(one).removeCue(0),weighted);
});

test('An invalid phrase edit leaves the performance alone and unfinished syntax remains lossless',()=>{
  const live=core.compile(example);
  assert(live.ok,live.message);
  const one=carbonSyntax(example).addCue('dawn','drop',32);
  const duplicate=carbonSyntax(one).addCue('dawn','drop',32);
  assert(!core.check(duplicate).ok);
  assert.equal(core.current,live);
  for(let i=0;i<one.length;i+=7){
    const draft=one.slice(0,i);
    assert.equal(carbonSyntax(draft).parts.map(t=>t.text).join(''),draft);
  }
});
