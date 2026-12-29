import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startMerge, canStage, selectScene, joins } from './scene-merge.ts'
import { songHistory } from './song-history.ts'

const src = ['a','b','c'].map((id, i) => ({
  id, operation:id, state:'pending',
  scenes:Array.from({length:8},(_,n) => ({
    role:'return', first:1+n*4+(i===2?1:0), last:4+n*4+(i===2?1:0),
  })),
}))

test('source changes, gaps and score edges need fresh auditions', () => {
  let m = startMerge(src, 64)
  for (const n of [3,0,1]) m = selectScene(m,0,n)
  assert.equal(canStage(m),false)
  m = selectScene(m,1,1)
  assert.deepEqual(joins(m),[5,9,13,17])
  assert.deepEqual(m.picks.map(p=>p.name),['a','b','a'])
  assert.throws(()=>selectScene(m,2,0), /overlapping/)
  m = {...m,heard:joins(m)}
  assert.ok(canStage(m))
  assert.equal(canStage({...m,playing:5}),false)
  assert.deepEqual(selectScene(m,0,3).heard,[])
  assert.deepEqual(selectScene(m,1,3).heard,[])
  assert.throws(()=>startMerge([src[0],{...src[1],state:'stale'}],64))
})

test('adjacent scenes from one source form one run', () => {
  let m=startMerge(src, 32)
  for (let n=0;n<8;n++) m=selectScene(m,n<4?0:1,n)
  assert.deepEqual(joins(m),[17])
  assert.equal(canStage(m),false)
  assert.equal(canStage({...m,heard:[17]}),true)
  assert.throws(()=>selectScene(m,2,7),/overlapping/)
})

test('preview validates both pins, keeps source bytes and stages the exact auditioned score', () => {
  const module = new WebAssembly.Module(readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'))
  const book = songHistory(module, readFileSync('../compositions/ap-001/the-harmonica.json'))
  const {plan,first,last}=JSON.parse(readFileSync('../compositions/ap-001/the-harmonica.arc.json'))
  const base=book.version().score
  for (const op of ['quiet','loud']) {
    const {operation_id, note, ...body}=plan
    body.scenes[1].target[0]=op==='quiet'?600:2200
    const packet={format:'acid-pal/song-review/1',actor:'local',base,recipe:{
      expected:66, operation_id:op,note,change:{kind:'arrange',first,last,...body}}}
    book.change(book.state,{kind:'stage',packet:JSON.stringify(packet)})
  }
  const pin=book.state
  const bytes=book.bundle()
  const [a,b]=pin.proposals
  assert.equal(a.scenes.length,4)
  const picks=[{proposal:a.id,first:49},{proposal:b.id,first:93}]
  const preview=book.previewMerge(pin,93,96,picks)
  assert.deepEqual(book.bundle(),bytes)
  assert.equal(preview.base,base)
  assert.equal(JSON.parse(preview.candidate).performance[95].cutoff_hz,2200)
  assert.throws(()=>book.previewMerge({...pin,head:'wrong'},93,96,picks))
  assert.throws(()=>book.previewMerge(pin,93,96,picks.slice().reverse()))
  book.change(pin,{kind:'stage',packet:preview.packet})
  assert.throws(()=>book.previewMerge(pin,93,96,picks))
  assert.equal(book.pair(book.state.tip).candidate,preview.candidate)
  assert.equal(book.version().score,base)
})
