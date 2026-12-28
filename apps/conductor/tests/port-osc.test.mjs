import test from 'node:test';
import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { request } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { decodeOsc, createOscGate, startBridge } from '../tools/port-osc.mjs';

function string(text){
  const payload=Buffer.from(text,'utf8');
  return Buffer.concat([payload,Buffer.alloc(4-payload.length%4)]);
}
function int(n){
  const b=Buffer.alloc(4);
  b.writeInt32BE(n);
  return b;
}
function osc(path,tag,value=0){
  const parts=[string(path),string(','+tag)];
  if(tag==='i')parts.push(int(value));
  if(tag==='f'){
    const f=Buffer.alloc(4);
    f.writeFloatBE(value);
    parts.push(f);
  }
  return Buffer.concat(parts);
}
function bundle(...members){
  return Buffer.concat([string('#bundle'),int(0),int(1),...members.flatMap(m=>[int(m.length),m])]);
}
const message=osc('/stage/scatter','f',.75);
const high=osc('/a/play','T');
const low=osc('/a/play','F');

test('OSC scalars use big-endian wire values and retain exact paths',()=>{
  const path='/Stage_1/abc-23';
  for(const [tag,n,value] of [
    ['i',0,0],['i',1,1],['i',127,1],['i',-1,0],['f',.25,.25],
    ['f',-10,0],['f',3,1],['T',0,1],['F',0,0]
  ])assert.deepEqual(decodeOsc(osc(path,tag,n)),[{path,value}]);
  for(let n=1;n<64;n++){
    const path='/'+'x'.repeat(n);
    assert.deepEqual(decodeOsc(osc(path,'T')),[{path,value:1}]);
  }
});

test('OSC only accepts single finite scalars, exact lengths, zero padding and literal addresses',()=>{
  const invalid=['','/','key','//abc','/a/','/a//b','/*','/a?','/á','/x y','/..','/{ab}','/\n','/x\n','/'+'x'.repeat(64)];
  for(const path of invalid)assert.deepEqual(decodeOsc(osc(path,'i',1)),[],path);
  for(const n of [NaN,Infinity,-Infinity])assert.deepEqual(decodeOsc(osc('/x','f',n)),[]);
  for(const tag of ['s','N','b','ff','Tf','TT',''])assert.deepEqual(decodeOsc(osc('/x',tag)),[]);
  for(const value of [null,{},[],0,Buffer.alloc(8192),Buffer.alloc(16,255),Buffer.concat([message,int(0)])])
    assert.deepEqual(decodeOsc(value),[]);
  for(let n=0;n<message.length;n++)assert.deepEqual(decodeOsc(message.subarray(0,n)),[]);
  for(const n of [1,3,6,7]){
    const p=osc('/x','f',.5);
    p[n]=n===1?0xf8:1;
    assert.deepEqual(decodeOsc(p),[]);
  }
});

test('OSC bundles preserve press/release order, bound nesting and reject partial packets atomically',()=>{
  const valid=bundle(high,bundle(message,low));
  assert.deepEqual(decodeOsc(valid),[
    {path:'/a/play',value:1},{path:'/stage/scatter',value:.75},{path:'/a/play',value:0}
  ]);
  assert.equal(decodeOsc(bundle(...Array(32).fill(high))).length,32);
  assert.deepEqual(decodeOsc(bundle(...Array(33).fill(high))),[]);
  assert.equal(decodeOsc(bundle(bundle(valid))).length,3);
  assert.deepEqual(decodeOsc(bundle(bundle(bundle(valid)))),[]);
  assert.deepEqual(decodeOsc(bundle(high,osc('/wrong','s'))),[]);
  assert.deepEqual(decodeOsc(bundle(high,bundle())),[]);
  for(const size of [0,1,-1,0x7ffffffc,high.length+4]){
    const wrong=Buffer.from(valid);
    wrong.writeInt32BE(size,16);
    assert.deepEqual(decodeOsc(wrong),[]);
  }
  for(const time of [0,2,65536]){
    const late=Buffer.from(valid);
    late.writeUInt32BE(time,12);
    assert.deepEqual(decodeOsc(late),[]);
  }
});

test('OSC rate budgets discard whole packets and recover without a backlog',()=>{
  let t=0;
  const accept=createOscGate(()=>t);
  const chord=bundle(...Array(32).fill(message));
  assert.equal(accept(chord).length,32);
  assert.equal(accept(chord).length,32);
  assert.equal(accept(message).length,0);
  t+=125;
  assert.equal(accept(message).length,1);
  assert.equal(accept(chord).length,0);
  assert.equal(accept(message).length,1);
  t+=1000;
  for(let i=0;i<128;i++)assert.equal(accept(Buffer.alloc(0)).length,0);
  assert.equal(accept(high).length,0);
  t+=4;
  assert.equal(accept(high).length,1);
});

test('OSC bridge rejects invalid port settings before opening any sockets',async()=>{
  for(const n of [-1,65536,1.5,NaN,'9000']){
    await assert.rejects(startBridge({player:'test',http:n}),/integer port/);
    await assert.rejects(startBridge({player:'test',udp:n}),/integer port/);
  }
});

// Kept separate from the offline build because some development sandboxes
// deny even a temporary listen socket on localhost.
if(process.argv.includes('--loopback')){
  const host='127.0.0.1';
  const accept={Accept:'text/event-stream','Sec-Fetch-Site':'same-origin'};
  function open(origin,headers=accept,path='/osc',method='GET'){
    return new Promise((ok,fail)=>{
      const req=request(origin+path,{headers,method,agent:false},ok);
      req.on('error',fail);
      req.end();
    });
  }
  async function read(res){
    const messages=[];
    const lines=res[Symbol.asyncIterator]();
    let pending='';
    return async()=>{
      while(!messages.length){
        const {done,value}=await lines.next();
        if(done)throw Error('Stream closed');
        pending+=value.toString();
        const parts=pending.split('\n\n');
        pending=parts.pop();
        for(const item of parts){
          const [event,data]=item.split('data: ');
          messages.push([event.trim(),JSON.parse(data)]);
        }
      }
      return messages.shift();
    };
  }
  async function release(bridge){
    for(let i=0;i<100&&bridge.udpPort;i++)await wait(5);
    assert.equal(bridge.udpPort,0);
  }

  test('Loopback serves only the player and checks the stream origin before opening UDP',{timeout:5000},async t=>{
    const b=await startBridge({http:0,udp:0,player:'local instrument'});
    t.after(()=>b.close());
    const page=await open(b.origin,{},'/');
    const parts=[];
    for await(const part of page)parts.push(part);
    assert.equal(Buffer.concat(parts).toString(),'local instrument');
    assert.equal(page.headers['access-control-allow-origin'],undefined);
    assert.equal(page.headers['cross-origin-resource-policy'],'same-origin');
    for(const [headers,path,method,status] of [
      [{},'/osc','GET',403],
      [{...accept,Host:'other.test'},'/','GET',403],
      [{...accept,Origin:'https://other.test'},'/osc','GET',403],
      [{...accept,'Sec-Fetch-Site':'cross-site'},'/osc','GET',403],
      [{...accept,Accept:'*/*'},'/osc','GET',403],
      [accept,'/osc','POST',405],[accept,'/osc?other','GET',404],
      [accept,'/dist/Carbon-Port.html','GET',404],[accept,'/README.md','GET',404]
    ]){
      const res=await open(b.origin,headers,path,method);
      assert.equal(res.statusCode,status,path);
      res.resume();
      assert.equal(b.udpPort,0);
    }
  });

  test('Loopback forwards real UDP to opted-in clients, releases its port and can reconnect',{timeout:5000},async t=>{
    const b=await startBridge({http:0,udp:0,player:'local instrument'});
    t.after(()=>b.close());
    const first=await open(b.origin);
    assert.equal(first.statusCode,200);
    const port=b.udpPort;
    assert(port>0);
    const second=await open(b.origin,{Accept:'text/event-stream',Origin:b.origin});
    const clients=await Promise.all([read(first),read(second)]);
    for(const next of clients)assert.deepEqual(await next(),['event: ready',{udpPort:port}]);
    const source=createSocket('udp4');
    t.after(()=>source.close());
    source.send(bundle(high,osc('/bad','s')),port,host);
    source.send(bundle(high,message,low),port,host);
    for(const next of clients){
      for(const event of decodeOsc(bundle(high,message,low)))assert.deepEqual(await next(),['',event]);
    }
    first.destroy();
    source.send(low,port,host);
    assert.deepEqual(await clients[1](),['',{path:'/a/play',value:0}]);
    second.destroy();
    await release(b);
    const check=createSocket('udp4');
    check.bind(port,host);
    await once(check,'listening');
    check.close();
    const again=await open(b.origin);
    const next=await read(again);
    assert.deepEqual(await next(),['event: ready',{udpPort:b.udpPort}]);
    again.destroy();
    await release(b);
    await b.close();
    await b.close();
  });

  test('Loopback reports a busy UDP port and recovers when the port becomes free',{timeout:5000},async t=>{
    const occupied=createSocket('udp4');
    occupied.bind(0,host);
    await once(occupied,'listening');
    const port=occupied.address().port;
    const b=await startBridge({http:0,udp:port,player:'local instrument'});
    t.after(()=>b.close());
    const refused=await open(b.origin);
    refused.resume();
    assert.equal(refused.statusCode,503);
    assert.equal(b.udpPort,0);
    occupied.close();
    const accepted=await open(b.origin);
    const next=await read(accepted);
    assert.deepEqual(await next(),['event: ready',{udpPort:port}]);
    accepted.destroy();
  });
}
