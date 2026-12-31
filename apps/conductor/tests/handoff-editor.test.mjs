import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {carbonSyntax} from '../src/carbon-editor.mjs';
import {makeEngine} from '../src/engine.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const {carbon:core}=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const demo=read('Handoff.mleko').toString();
const previous=read('Harmony.mleko').toString();
function check(source){
  const draft=core.check(source);
  assert(draft.ok,draft.message);
  return draft;
}

test('Handoff can be added, bypassed and restored without removing other locks or comments',()=>{
  const noLocks=read('Carbon.mleko').toString();
  assert.equal(carbonSyntax(noLocks).setTransition(true),noLocks);
  assert.equal(carbonSyntax(previous).setTransition(false),previous);
  const src=previous.replace('pair(breakdown, weight: 0.75)','pair(breakdown, weight: 0.75) # keep').replaceAll('\n','\r\n');
  const next=carbonSyntax(src).setTransition(true);
  assert(next.includes('# keep\r\n    transition(dawn, to: dusk) {\r\n      anticipate: 32beat'));
  assert.deepEqual(check(next).transition,check(demo).transition);
  for(const field of ['lock','phrase','harmony','keys','routes','reactions'])
    assert.deepEqual(check(next)[field],check(src)[field]);
  const off=carbonSyntax(next).setTransition(false);
  assert.equal(check(off).transition.enabled,false);
  assert.equal(carbonSyntax(off).setTransition(true),next);
  const implicit=next.replace('native_key\r\n      enabled: true','native_key # pitch');
  assert.equal(carbonSyntax(implicit).setTransition(true),implicit);
  const explicit=carbonSyntax(implicit).setTransition(false);
  assert(explicit.includes('native_key # pitch\r\n      enabled: false\r\n    }'));
  assert.equal(check(explicit).transition.enabled,false);
  const inline=implicit.replace('native_key # pitch\r\n    }','native_key}');
  assert.equal(check(carbonSyntax(inline).setTransition(false)).transition.enabled,false);
});

test('Control edits preserve renamed decks, Unicode, comments and ordinary transition deck reactions',()=>{
  const src=demo.replace('"Carbon"','"✦ transition(fake, to: other)"')
    .replaceAll('dawn','transition').replaceAll('dusk','arrive')
    .replace('duration: 16beat','duration: # duration: 32beat\n         16beat');
  const syntax=carbonSyntax(src);
  assert.equal(syntax.parts.map(t=>t.text).join(''),src);
  assert.equal(syntax.routes.length,4);
  assert.equal(syntax.reactions.length,3);
  assert.equal(syntax.reactions[0].deck,'transition');
  assert.equal(syntax.reactions[0].section.text,'drop');
  const {transition:t,onTension,onResolve}=syntax;
  const edited=syntax.replace([
    [t.anticipate,64],[t.duration,12],[t.arrive,'breakdown'],[t.harmony,'exact'],
    [t.tension,'linear'],[t.bass,'blend'],[t.resolve,'matched_key'],
    [onTension.scatter,.23],[onTension.pull,.24],[onResolve.flash,.44],[onResolve.merge,.66]
  ]);
  assert(edited.includes('duration: # duration: 32beat\n         12beat'));
  const draft=check(edited);
  assert.deepEqual(draft.transition,{
    from:0,to:1,anticipate:64,duration:12,arrive:'breakdown',harmony:'exact',tension:'linear',
    bass:'blend',resolve:'matched_key',enabled:true,onTension:{scatter:.23,pull:.24},onResolve:{flash:.44,merge:.66}
  });
  assert.equal(draft.harmony.mode,'compatible');
  const flip=carbonSyntax(edited).setMaster('arrive','transition');
  assert.deepEqual(check(flip).transition,{...draft.transition,from:1,to:0});
  assert.equal(carbonSyntax(flip).setMaster('transition','arrive'),edited);
});

test('Both transition visual cues can be removed or added separately',()=>{
  const remove=(s,name)=>carbonSyntax(s).setTransitionEffect(name,false);
  const add=(s,name)=>carbonSyntax(s).setTransitionEffect(name,true);
  const noTension=remove(demo,'onTension');
  assert.deepEqual(check(noTension).transition.onTension,{});
  assert.deepEqual(check(noTension).transition.onResolve,check(demo).transition.onResolve);
  const neither=remove(noTension,'onResolve');
  assert.deepEqual(check(neither).transition.onResolve,{});
  for(const [first,second] of [['onResolve','onTension'],['onTension','onResolve']]){
    const one=add(neither,first);
    assert.equal(add(one,first),one);
    const both=add(one,second);
    assert.deepEqual(check(both).transition,check(demo).transition);
    assert.equal(remove(remove(both,first),second),neither);
  }
  const inside=demo.replace('flash: 1, merge','flash: 1, # retain\n      merge');
  const retained=remove(inside,'onResolve');
  assert(retained.includes('# retain'));
  assert.deepEqual(check(retained).transition.onResolve,{});
  const custom=demo.replace('flash: 1, merge: 0.98','flash: 0.74, merge: 0.802');
  const previous=carbonSyntax(custom).onResolve;
  const restored=carbonSyntax(remove(custom,'onResolve')).setTransitionEffect('onResolve',true,previous);
  assert.deepEqual(check(restored).transition,check(custom).transition);
});

test('Incomplete and invalid handoff edits preserve the active score',()=>{
  const live=core.compile(demo);
  assert(live.ok,live.message);
  const tokens=carbonSyntax(demo);
  assert(!core.check(tokens.replace([[tokens.transition.duration,53]])).ok);
  for(let i=tokens.transition.start;i<=tokens.onResolve.end;i++){
    const text=demo.slice(0,i);
    assert.equal(carbonSyntax(text).parts.map(t=>t.text).join(''),text);
  }
  assert.equal(core.current,live);
});
