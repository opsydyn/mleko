import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sessionCompiler,score} from '../synapse/session/score.mjs';

const parse=await sessionCompiler(readFileSync(new URL('../synapse/synapse.wasm',import.meta.url)));
const limits={eq:4,ratio:3,width:25};
const base={hz:15999.99,gain:-1.75,threshold:-18.01,ratio:1.15,spread:99.5};
const take={rate:192000,frames:691200000,base,events:[
  {frame:0,key:'gain',value:-4},
  {frame:0,key:'gain',value:2.37},
  {frame:0,key:'spread',value:125},
  {frame:691199999,key:'hz',value:16000}
]};

test('Session round-trips same-frame moves and the final frame of an hour at 192 kHz',()=>{
  assert.deepEqual(parse(score(take),limits),take);
  assert.deepEqual(parse(score({...take,events:[]}),limits),{...take,events:[]});
  const multiline=score(take).replaceAll(' ','\r\n').replaceAll('-', '-\n');
  assert.deepEqual(parse('# 🎛\n'+multiline,limits),take);
});

test('The Blood session grammar and the score enforce frame, type and value bounds',()=>{
  const source=score(take);
  for(const invalid of [
    source.replace('691200000','691200001'),source.replace('rate 192000','rate 192001'),
    source.replace('at 691199999','at 691200000'),source.replace('at 0','at 1'),
    source.replace('at 0','at 0.5'),source.replace('at 0','at -1'),
    source.replace('2.37','2.371'),source.replace('2.37','NaN'),
    source.replace('gain -4','gain -4.01'),source.replace('gain -4','gain --4'),
    source.replace('spread 125','spread 125.01'),source.replace('ratio 1.15','ratio 3.01'),
    source.replace('threshold -18.01','threshold -48.01'),source.replace('hz 16000','hz 39'),
    source.replace('gain -1.75','hz 100'),source.replace('spread 125','volume 1'),
    source+'\napprove',source.slice(0,-1),'',undefined
  ])assert.throws(()=>parse(invalid,limits));
  assert.deepEqual(parse(source,limits),take);
});

test('Paged compilation retains 100,001 points and rejects late faults without leaking state',()=>{
  const many={...take,events:Array.from({length:100001},(_,i)=>({
    frame:i*6000,key:'gain',value:(i%801-400)/100
  }))};
  const text=score(many);
  assert.deepEqual(parse(text,limits),many);
  assert.throws(()=>parse(text.replace('at 600000000','at 1'),limits),/Line 100004 /);
  assert.deepEqual(parse(score(take),limits),take);
});

test('Pages carry the parser state across a split signed number and inline events',()=>{
  const inline=score({...take,events:Array(4000).fill(take.events[0])}).replaceAll('\n',' ');
  const index=inline.indexOf('-1.75');
  const padded=' '.repeat(32768-index-2)+inline.replace('-1.75','- 1.75');
  const decoded=parse(padded,limits);
  assert.equal(decoded.events.length,4000);
  assert.equal(decoded.base.gain,-1.75);
});
