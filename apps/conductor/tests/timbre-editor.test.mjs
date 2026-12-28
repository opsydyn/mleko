import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {carbonSyntax} from '../src/carbon-editor.mjs';
import {makeEngine} from '../src/engine.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const {carbon:core}=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const demo=read('Timbre.mleko').toString();
const previous=read('Handoff.mleko').toString();
function check(source){
  const draft=core.check(source);
  assert(draft.ok,draft.message);
  return draft;
}

test('Timbre requires lock and harmony, can be inserted independently of Handoff or Phrases',()=>{
  for(const file of ['Carbon','Lock','Phrase']){
    const source=read(file+'.mleko').toString();
    assert.equal(carbonSyntax(source).setTimbre(true),source);
  }
  const locked=read('Lock.mleko').toString();
  const harmonyOnly=carbonSyntax(locked).setHarmony(true);
  for(const source of [harmonyOnly,previous]){
    const before=source.replace('change: 4beat, enabled: true)','change: 4beat, enabled: true) # keep')
      .replaceAll('\n','\r\n');
    assert.equal(carbonSyntax(before).setTimbre(false),before);
    const after=carbonSyntax(before).setTimbre(true);
    assert(after.includes('# keep\r\n    timbre('));
    assert.deepEqual(check(after).timbre,check(demo).timbre);
    const off=carbonSyntax(after).setTimbre(false);
    assert.equal(check(off).timbre.enabled,false);
    assert.equal(carbonSyntax(off).setTimbre(true),after);
    for(const key of ['harmony','phrase','transition','routes','reactions','lock','pace'])
      assert.deepEqual(check(off)[key],check(before)[key]);
  }
});

test('Timbre edits preserve inline comments, Unicode and independent bass controls',()=>{
  const source=demo.replace('"Carbon"','"✦ timbre(fake)"').replaceAll('dawn','timbre')
    .replace('bass: 0.9','bass: # timbre(formants: 1)\n      0.9')
    .replace('transients: 0.8, enabled: true','transients: 0.8');
  const syntax=carbonSyntax(source);
  assert.equal(syntax.parts.map(t=>t.text).join(''),source);
  assert.equal(syntax.parts.find(t=>t.start===syntax.timbre.start).kind,'command');
  assert.equal(syntax.setTimbre(true),source);
  const {formants,bass,transients}=syntax.timbre;
  const edited=syntax.replace([[formants,0],[bass,0.125],[transients,1]]);
  assert(edited.includes('bass: # timbre(formants: 1)\n      0.125'));
  assert.deepEqual(check(edited).timbre,{formants:0,bass:0.125,transients:1,enabled:true});
  assert.equal(check(edited).transition.bass,'exchange');
  assert.deepEqual(check(edited).routes,check(source).routes);
  const off=carbonSyntax(edited).setTimbre(false);
  assert.deepEqual(check(off).timbre,{...check(edited).timbre,enabled:false});
  const flipped=carbonSyntax(off).setMaster('dusk','timbre');
  assert.deepEqual(check(flipped).timbre,check(off).timbre);
});

test('Malformed control values leave the active score alone',()=>{
  const live=core.compile(demo);
  assert(live.ok,live.message);
  const syntax=carbonSyntax(demo);
  for(const key of ['formants','bass','transients'])
    assert(!core.check(syntax.replace([[syntax.timbre[key],'1.01']])).ok);
  for(let i=syntax.timbre.start;i<=syntax.timbre.end;i++){
    const partial=demo.slice(0,i);
    assert.equal(carbonSyntax(partial).parts.map(t=>t.text).join(''),partial);
  }
  assert.equal(core.current,live);
});
