import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { carbonSyntax } from '../src/carbon-editor.mjs';
import { makeEngine } from '../src/engine.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const {carbon}=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const port=read('Port.mleko').toString();
const live=carbon.compile(port);
assert(live.ok,live.message);

const point=(target,beat,value,curve='linear')=>({target,beat,value,curve});
const a=point('mix.position',6,.22);
const b=point('silk.opacity',0,.5,'hold');
const c=point('ring.scatter',2.75,.85,'smooth');
const d=point('mix.position',12,0,'release');

function checked(text,want){
  const plan=carbon.check(text);
  assert(plan.ok,plan.message);
  assert.deepEqual(plan.gestures??[],want);
  const syntax=carbonSyntax(text);
  assert.deepEqual(syntax.gestures.map(g=>{
    assert.equal(text.slice(g.start,g.start+7),'gesture');
    assert.equal(text[g.end-1],')');
    for(const t of [g.owner,g.field,g.beat,g.value,g.curve])
      assert.equal(text.slice(t.start,t.end),t.text);
    assert.equal(g.field.kind,'value');
    assert.equal(g.curve.kind,'value');
    return point(g.target,+g.beat.text,+g.value.text,g.curve.text);
  }),want);
  assert.equal(syntax.parts.map(t=>t.text).join(''),text);
  assert.equal(syntax.setGestures(plan.gestures??[]),text);
  assert.equal(carbon.current,live);
  return syntax;
}

test('Adding, moving and clearing Trace lanes preserves controls, visual patches and the timeline',()=>{
  for(const newline of ['\n','\r\n','\r']){
    const source=('\ufeff# ✨ gesture(mix.play, 1beat, 1, hold)\n'+port
      .replace('"/port/abstract"))','"/port/abstract")) # do not detach')).replaceAll('\n',newline);
    const tree=checked(source,[]);
    const patched=tree.setGestures([a,b,c,d]);
    assert(patched.includes('# do not detach'+newline+'    gesture(mix.position, 6beat, 0.22, linear)'));
    const next=checked(patched,[a,b,c,d]);
    assert.deepEqual(next.controls,tree.controls);
    assert.deepEqual(next.projections,tree.projections);
    assert.deepEqual(next.keys,tree.keys);
    const shifted={...a,beat:6.25};
    const moved=next.setGestures([shifted,b,c,d]);
    assert.equal(moved,patched.replace('mix.position, 6beat','mix.position, 6.25beat'));
    const reordered=checked(moved,[shifted,b,c,d]).setGestures([d,b,a,c]);
    assert.equal(checked(reordered,[d,b,a,c]).setGestures([]),source);
  }
});

test('Trace edits keep comments, unchanged literals and interspersed calls in place',()=>{
  const text=port.replace('"Port"','"💡 gesture(ring.morph, 0beat, 0, hold)"')
    .replaceAll('dawn','gesture')
    .replace('    # Local OSC',`    gesture ( mix . position , 6.000 beat , 0.220 , linear )   # opening
    gesture(gesture. # split field
             sub, 3beat, # bass level
             1, hold) # keep these notes
    # Local OSC`)
    .replace('    # Eight cue',`    gesture(silk.opacity, 0beat, 0.5, hold)
    # Eight cue`);
  const bass=point('gesture.sub',3,1,'hold');
  const tree=checked(text,[b,a,bass]);
  assert.equal(tree.parts.filter(t=>t.kind==='command'&&t.text==='gesture').length,3);
  const inserted=tree.setGestures([b,c,a,bass]);
  assert.equal(inserted,text.replace('    gesture (','    gesture(ring.scatter, 2.75beat, 0.85, smooth)\n    gesture ('));
  const edited=checked(inserted,[b,c,a,bass]).setGestures([b,c,{...a,value:.35},{...bass,target:'dusk.drums'}]);
  assert.equal(edited,inserted.replace('0.220 ,','0.35 ,')
    .replace('gesture. # split field','dusk. # split field').replace('sub, 3beat','drums, 3beat'));
  const removed=carbonSyntax(edited).setGestures([b,c]);
  checked(removed,[b,c]);
  for(const comment of ['# opening','# split field','# bass level','# keep these notes'])
    assert(removed.includes(comment));
});

test('Source edits round recorder precision to Blood literals and reject unsafe or colliding values',()=>{
  const tree=carbonSyntax(port);
  const rows=[point('mix.volume',.00000001,.00000002),point('dawn.vocals',12345.1234,.12345678),
    point('dusk.sub',65535,1),point('ring.abstract',10,0)];
  checked(tree.setGestures(rows),rows);
  checked(tree.setGestures([point('silk.width',50/3,1/3)]),[point('silk.width',16.6666667,.33333333)]);
  for(const patch of [{target:'mix.volume) #'}, {target:'mix..position'}, {target:'a.b.c'},
    {curve:'step'}, {curve:'linear)'}, {beat:-1}, {beat:65536}, {beat:NaN}, {value:-.1},
    {value:'1'}, {value:Infinity}, {value:1.1}])
    assert.throws(()=>tree.setGestures([{...a,...patch}]));
  assert.throws(()=>tree.setGestures([a,{...a,beat:a.beat+1e-10}]),/one point/);
  assert.throws(()=>tree.setGestures(Array(129).fill(a)),/128/);
  assert.equal(carbon.check(tree.setGestures([{...a,target:'mix.play'}])).ok,false);
});

test('All 21 lanes and 128 source points survive arbitrary order and scoped batch edits',()=>{
  const names=carbon.gestureTargets(live);
  const rows=Array.from({length:128},(_,i)=>point(names[(i*7+Math.floor(i/3))%names.length],
    i/8,(i%11)/10,['linear','hold','smooth','release'][i%4]));
  assert.equal(new Set(rows.map(p=>p.target)).size,21);
  const text=carbonSyntax(port).setGestures(rows);
  const reverse=rows.toReversed();
  const next=checked(text,rows).setGestures(reverse);
  const shortened=rows.filter((_,i)=>i%3);
  const edited=checked(next,reverse).setGestures(shortened);
  assert.equal(checked(edited,shortened).setGestures([]),port);
  for(let i=text.indexOf('    gesture(');i<text.length;i+=113){
    const draft=text.slice(0,i);
    assert.equal(carbonSyntax(draft).parts.map(t=>t.text).join(''),draft);
  }
});
