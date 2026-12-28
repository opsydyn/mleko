import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { carbonSyntax } from '../src/carbon-editor.mjs';
import { makeEngine } from '../src/engine.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const demo=read('Carbon.mleko').toString();
const engine=await makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const core=engine.carbon;
const live=core.compile(demo);
assert(live.ok,live.message);

test('Carbon editor maps typed fields by token despite decoys, renamed decks and Unicode',()=>{
  const src=demo.replace('"Carbon"','"🪩 at(9beat) dusk.pull"')
    .replaceAll('dawn','at').replaceAll('dusk','on')
    .replace('mix: 0.2','mix:# scatter: 0.45, at(1beat)\n      0.2');
  const checked=core.check(src);
  assert(checked.ok,checked.message);
  const s=carbonSyntax(src);
  assert.equal(s.parts.map(t=>t.text).join(''),src);
  assert.equal(s.keys.length,4);
  assert.equal(s.decks.length,2);
  assert.equal(s.routes.length,4);
  assert.equal(s.reactions.length,3);
  assert.equal(s.routes[0].target,'on');
  assert.equal(s.routes[0].signal.text,'bass');
  assert.equal(s.reactions[0].section.text,'drop');
  const next=s.replace([[s.header.master,'on'],[s.keys[2].scatter,0.75],
    [s.keys[1].mix,0.1],[s.keys[1].beat,3.5],[s.decks[0].ink,'rose']]);
  assert.equal(next,src.replace('master: at','master: on')
    .replace('scatter: 0.08','scatter: 0.75').replace('      0.2','      0.1')
    .replace('4beat','3.5beat').replace('ink: ice','ink: rose'));
  const plan=core.check(next);
  assert(plan.ok,plan.message);
  assert.equal(plan.master,1);
  assert.equal(plan.keys[1].beat,3.5);
  assert.equal(plan.keys[1].mix,0.1);
  assert.equal(core.current,live);
});

test('Carbon editor inserts and removes keys without changing comments or CRLF source',()=>{
  const src=demo.replace('scatter: 0.34)','scatter: 0.34) # second key').replaceAll('\n','\r\n');
  const point={beat:6,mix:0.22,pull:0.47,scatter:0.77};
  const next=carbonSyntax(src).insert(1,point);
  assert(next.includes(' # second key\r\n    at(6beat,'));
  assert.deepEqual(core.check(next).keys[2],point);
  assert.equal(carbonSyntax(next).remove(2),src);
  assert.equal(carbonSyntax(src).remove(0),src);
  const wrapped=carbonSyntax(src).insert(3,{...point,beat:15.25});
  assert.equal(core.check(wrapped).keys.at(-1).beat,15.25);
  const within=wrapped.replace('at(15.25beat,','at(15.25beat, # Preserve me\n');
  const removed=carbonSyntax(within).remove(4);
  assert(removed.includes('# Preserve me'));
  assert(core.check(removed).ok);
});

test('Carbon routing edits address the original statement even when targets are reordered in the plan',()=>{
  const s=carbonSyntax(demo);
  const next=s.replace([[s.routes[0].signal,'energy'],[s.routes[0].depth,0.8],
    [s.routes[3].delay,1.25],[s.routes[3].send,0.35],[s.reactions[1].flash,0.1]]);
  const plan=core.check(next);
  assert(plan.ok,plan.message);
  const duck=plan.routes.find(r=>r.target===1&&r.kind==='duck');
  const echo=plan.routes.find(r=>r.target===1&&r.kind==='echo');
  assert.equal(duck.signal,'energy');
  assert.equal(duck.depth,0.8);
  assert.equal(echo.delay,1.25);
  assert.equal(echo.send,0.35);
  assert.equal(plan.reactions.find(r=>r.section==='buildup').flash,0.1);
  assert.equal(core.current,live);
});

test('Carbon editor handles unfinished source while the live score remains intact',()=>{
  for(let i=0;i<demo.length;i+=3){
    const src=demo.slice(0,i);
    assert.equal(carbonSyntax(src).parts.map(p=>p.text).join(''),src);
  }
  const s=carbonSyntax(demo);
  const bad=core.check(s.replace([[s.keys[1].beat,8]]));
  assert(!bad.ok && bad.line && bad.column);
  assert.equal(core.current,live);
});

test('Carbon can pin and release a grid without losing a custom unit, comment or the other deck',()=>{
  const source=demo.replace(', tempo: auto, origin: auto','');
  const first=carbonSyntax(source).setGrid(0,'tempo','129.7');
  assert.equal(core.check(first).decks[0].tempo,129.7);
  const timed=first.replace('origin: auto','origin: 0.04 # kick\n s');
  const next=carbonSyntax(timed).setGrid(0,'origin','139');
  assert(next.includes('139ms # kick\n '));
  const released=carbonSyntax(next).setGrid(0,'tempo','');
  const plan=core.check(released);
  assert(plan.ok,plan.message);
  assert.equal(plan.decks[0].tempo,'auto');
  assert.equal(plan.decks[0].origin,.139);
  assert.deepEqual(plan.decks[1],live.decks[1]);
});
