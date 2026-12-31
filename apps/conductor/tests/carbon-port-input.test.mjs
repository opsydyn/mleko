import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPortInput, createPortRouter } from '../src/carbon-port-input.mjs';
import { makeEngine } from '../src/engine.mjs';

// Exercise the real compiled Port record with synthetic Web MIDI and
// EventSource boundaries. No device or network permission is needed here.
const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const {carbon:core}=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const source=read('Stage.mleko').toString().replace('    # Launch',`
    control(mix.position, by: cc(1,16))
    control(mix.play, by: note(2,36))
    control(mix.mute, by: cc(16,127))
    control(dawn.speed, by: cc(1,20))
    control(dusk.drums, by: cc(1,21))
    control(ring.scatter, by: note(1,42))
    control(mix.position, by: osc("/mix/position"))
    control(mix.play, by: osc("/mix/play"))
    # Launch`);
function compile(text=source){
  const plan=core.check(text);
  assert(plan.ok,plan.message);
  return plan;
}
const defaultPlan=compile();
const cc=(number,channel=1)=>({kind:'cc',channel,number});
const note=(number,channel=1)=>({kind:'note',channel,number});
const osc=path=>({kind:'osc',path});
const fader=cc(16),play=note(36,2),mute=cc(127,16),scatter=note(42);
const pos=osc('/mix/position'),start=osc('/mix/play');
class MidiPort extends EventTarget{
  constructor(id){
    super();
    Object.assign(this,{id,name:'Input '+id,state:'connected',opened:0,closed:0});
  }
  async open(){this.opened++;return this.pending?.promise??this;}
  async close(){this.closed++;}
  send(...bytes){
    this.dispatchEvent(Object.assign(new Event('midimessage'),{data:new Uint8Array(bytes)}));
  }
}
function midiSession(...devices){
  const access=new EventTarget();
  access.inputs=new Map(devices.map(d=>[d.id,d]));
  access.changed=()=>access.dispatchEvent(new Event('statechange'));
  return access;
}
function device(access=midiSession(),env={}){
  const packets=[],resets=[],requests=[];
  let updates=0;
  const input=createPortInput({
    env:{navigator:{async requestMIDIAccess(options){requests.push(options);return access;}},...env},
    receive:(...args)=>packets.push(args),reset:bus=>resets.push(bus),update:()=>updates++
  });
  return {input,packets,resets,requests,get updates(){return updates;}};
}

test('MIDI requests no SysEx, auto-selects only a single connected port and decodes CC and note edges',async()=>{
  const a=new MidiPort('a'),b=new MidiPort('b');
  b.state='disconnected';
  const {input,packets,requests}=device(midiSession(a,b));
  assert.deepEqual(requests,[]);
  assert.equal(await input.midi(),true);
  assert.deepEqual(requests,[{sysex:false}]);
  assert.equal(input.read().selected,'a');
  assert.deepEqual(input.read().inputs,[{id:'a',name:'Input a'}]);
  assert.equal(a.opened,1);
  assert.equal(b.opened,0);
  // Unsupported status families, malformed lengths and invalid data bytes.
  for(const bytes of [[0x90],[0xb0,16],[0x90,1,7,0],[0xb0,128,127],[0xb0,16,128],
      [0xf8],[0xf0,0x7d,0xf7],[0xe0,5,0],[0xa0,5,0],[0xc0,5,0],[0xd0,5,0]])a.send(...bytes);
  b.send(0x91,36,127);
  assert.deepEqual(packets,[]);
  a.send(0xb0,16,127);
  a.send(0xbf,127,0);
  a.send(0x91,36,1);
  a.send(0x81,36,125); // Ignore note-off velocity.
  a.send(0x90,42,110);
  a.send(0x90,42,0);
  assert.deepEqual(packets,[[fader,1],[mute,0],[play,1/127],[play,0],[scatter,110/127],[scatter,0]]);
  assert.equal(await input.midi(),false);
  assert.equal(a.closed,1);
  a.send(0x91,36,127);
  assert.equal(packets.length,6);
  assert.equal(input.read().enabled,false);
});

test('Hotplug, replacement port and stale open rejection cannot steal the selected device',async()=>{
  const a=new MidiPort('a'),b=new MidiPort('b');
  b.name='';b.manufacturer='Board';
  const access=midiSession(a,b);
  const {input,packets,resets}=device(access);
  await input.midi();
  assert.equal(input.read().selected,'');
  assert.equal(input.read().inputs[1].name,'Board');
  a.pending=Promise.withResolvers();
  input.select('a');
  input.select('a');
  assert.equal(a.opened,1);
  input.select('b');
  a.pending.reject(Error('gone'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(input.read().selected,'b');
  a.send(0x91,36,1);
  b.send(0xb0,16,1);
  b.state='disconnected';access.changed();
  assert.equal(input.read().selected,'');
  assert.match(input.read().midiMessage,/disconnect/i);
  assert.equal(b.closed,1);
  assert.equal(resets.at(-1),'midi');
  const next=new MidiPort('b');
  access.inputs.set('b',next);access.changed();
  assert.equal(next.opened,0);
  input.select('b');
  b.send(0x91,36,127);
  next.send(0xb0,16,2);
  assert.deepEqual(packets,[[fader,1/127],[fader,2/127]]);
  input.dispose();
  assert.equal(next.closed,1);
  assert.equal(await input.midi(),false);
  next.send(0x91,36,127);
  assert.equal(packets.length,2);
});

test('Permission refusal, an unavailable API and a canceled request keep the player disconnected',async()=>{
  for(const navigator of [{},{async requestMIDIAccess(){throw Error('denied');}}]){
    const {input}=device(undefined,{navigator});
    assert.equal(await input.midi(),false);
    assert.equal(input.read().enabled,false);
    assert.match(input.read().midiMessage,/unavailable|denied/i);
  }
  const decision=Promise.withResolvers(),port=new MidiPort('a');
  const pending=device(decision.promise);
  const first=pending.input.midi();
  assert(pending.input.read().waiting);
  assert.equal(await pending.input.midi(),false);
  decision.resolve(midiSession(port));
  assert.equal(await first,false);
  assert.equal(port.opened,0);
  assert.equal(pending.input.read().enabled,false);
  port.pending=Promise.withResolvers();
  const access=midiSession(port),active=device(access);
  await active.input.midi();
  port.pending.reject(Error('denied'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(active.input.read().selected,'');
  assert.match(active.input.read().midiMessage,/could not open/i);
  active.input.dispose();
  const before=active.updates;
  access.changed();
  assert.equal(active.updates,before);
  port.send(0x91,36,127);
  assert.equal(active.packets.length,0);
});

test('OSC only accepts well-formed messages after the local bridge announces a valid UDP port',()=>{
  const sockets=[];
  class Socket extends EventTarget{
    constructor(path){super();this.path=path;sockets.push(this);}
    ready(udpPort){this.dispatchEvent(new MessageEvent('ready',{data:JSON.stringify({udpPort})}));}
    message(data){this.onmessage({data:typeof data==='string'?data:JSON.stringify(data)});}
    close(){this.closed=true;}
  }
  const env={location:{protocol:'http:',hostname:'127.0.0.1'},EventSource:Socket};
  for(const location of [{protocol:'file:',hostname:''},{protocol:'http:',hostname:'example.org'}]){
    const local=device(undefined,{...env,location});
    assert.equal(local.input.osc(),false);
  }
  assert.equal(sockets.length,0);
  const {input,packets,resets}=device(undefined,env);
  assert(input.osc());
  const first=sockets[0];
  assert.equal(first.path,'/osc');
  const valid={path:'/mix/position',value:.75};
  first.message(valid);
  for(const port of [0,65536,1.5,null,'7000'])first.ready(port);
  assert(!input.read().ready);
  first.ready(7000);
  assert.equal(input.read().port,7000);
  for(const path of ['/','foo','//mix','/mix/','/a*b','/hello world','/'+('x'.repeat(64))])
    first.message({path,value:1});
  for(const value of ['1',null,'NaN',true])first.message({...valid,value});
  first.message('not JSON');
  first.message(' '.repeat(256)+JSON.stringify(valid));
  first.message(valid);
  first.onerror();
  assert(first.closed);
  assert(!input.read().ready&&!input.read().connected);
  assert.equal(resets.at(-1),'osc');
  input.osc();
  first.ready(8080);first.message(valid);first.onerror();
  assert(!input.read().ready);
  sockets[1].ready(9000);
  assert.equal(input.read().port,9000);
  sockets[1].message({path:'/mix/play',value:1});
  input.disconnect();
  sockets[1].message(valid);
  assert.deepEqual(packets,[[pos,.75],[start,1]]);
  assert(sockets[1].closed);
});

// A manual timer queue keeps coalescing tests independent of wall clock.
function harness(){
  const pending=new Map(),output=[],signals=[],learned=[];
  const h={time:0,id:0,plan:defaultPlan,allowed:true,levels:{},pending,output,signals,learned};
  h.advance=ms=>{
    const end=h.time+ms;
    for(;;){
      const next=[...pending].sort((a,b)=>a[1].due-b[1].due)[0];
      if(!next||next[1].due>end)break;
      h.time=next[1].due;
      pending.delete(next[0]);next[1].fn();
    }
    h.time=end;
  };
  h.router=createPortRouter({
    core,plan:()=>h.plan,allowed:()=>h.allowed,level:target=>h.levels[target],
    apply:(target,value,bus)=>{h.levels[target]=value;output.push([target,value,bus]);},
    signal:(...args)=>signals.push(args),learned:b=>learned.push(b),
    now:()=>h.time,schedule(fn,delay){pending.set(++h.id,{fn,due:h.time+delay});return h.id;},
    cancel:id=>pending.delete(id)
  });
  h.send=h.router.receive;
  return h;
}

test('Learn consumes a single source, ignores note release and leaves live actions bypassed',()=>{
  const h=harness();
  h.router.learn(true);
  h.send(play,0);
  assert(h.router.state.learning);
  h.send(play,.01);
  assert(!h.router.state.learning);
  assert.deepEqual(h.learned,[play]);
  assert.deepEqual(h.output,[]);
  h.send(play,0);
  h.router.learn(true);
  h.send(osc('/choose/Me'),.65);
  h.router.learn(true);
  h.send(cc(57),0);
  assert.deepEqual(h.learned,[play,osc('/choose/Me'),cc(57)]);
  h.send(note(36,3),1);
  assert.equal(h.signals.at(-1)[2],'Unassigned');
  h.send(play,NaN);h.send(play,Infinity);
  assert.deepEqual(h.output,[]);
  h.send(play,1);
  assert.deepEqual(h.output,[['mix.play',1,'midi']]);
});

test('Buttons fire on rises only and CC, note and OSC releases are independent',()=>{
  const h=harness();
  for(const x of [1/127,.4,.7,1,0,1,0])h.send(play,x);
  for(const x of [0,.49,.5,.75,0,.5,1,0])h.send(start,x);
  for(const x of [63/127,64/127,1,1,0])h.send(mute,x);
  assert.deepEqual(h.output,[
    ['mix.play',1,'midi'],['mix.play',1,'midi'],['mix.play',1,'osc'],['mix.play',1,'osc'],
    ['mix.mute',1,'midi']
  ]);
  h.send(scatter,.8);
  h.send(scatter,0);
  h.advance(16);
  assert.deepEqual(h.output.slice(-2),[['ring.scatter',.8,'midi'],['ring.scatter',0,'midi']]);
});

test('CC pickup waits for a crossing, then rearms when the mouse moves the owned control',()=>{
  const h=harness();
  const target='mix.position';
  h.levels[target]=.55;
  h.send(fader,.12);h.send(fader,.28);
  assert.deepEqual(h.output,[]);
  h.send(fader,.6);
  assert.equal(h.levels[target],.6);
  h.advance(20);
  h.send(fader,.94);
  h.levels[target]=.73;
  h.advance(20);
  h.send(fader,.9);
  assert.equal(h.levels[target],.73);
  h.send(fader,.67);
  assert.equal(h.levels[target],.67);
  h.router.pickup(false);
  h.send(fader,.05);
  assert.equal(h.levels[target],.05);
  h.advance(20);
  h.router.pickup(true);
  h.send(fader,.8);
  assert.equal(h.levels[target],.05);
  h.send(pos,.95);
  assert.equal(h.levels[target],.95);
});

test('A held transport consumes releases during a modal edit without losing the next press',()=>{
  const h=harness();
  h.send(play,1);
  h.allowed=false;
  h.send(play,0);
  h.send(fader,.6);
  h.send(mute,1);
  h.allowed=true;
  h.send(mute,1);
  h.send(play,1);
  assert.deepEqual(h.output,[['mix.play',1,'midi'],['mix.play',1,'midi']]);
});

test('High-rate input has one pending timer per target and delivers the last value on time',()=>{
  const h=harness();
  h.router.pickup(false);
  for(let i=0;i<2000;i++){
    const x=i/1999;
    h.send(fader,x);h.send(cc(20),x);h.send(cc(21),x);
    assert(h.pending.size<=3);
  }
  assert.equal(h.pending.size,3);
  assert.equal(h.output.length,3);
  h.advance(15);
  assert.equal(h.output.length,3);
  h.advance(1);
  assert.deepEqual(h.output.at(-1),['mix.position',1,'midi']);
  h.advance(44);
  assert.deepEqual(h.output.at(-1),['dusk.drums',1,'midi']);
  h.advance(100);
  assert.deepEqual(h.output.at(-1),['dawn.speed',1,'midi']);
  assert.equal(h.pending.size,0);
  assert.equal(h.output.length,6);
});

test('Bypass, reset, mapping replacement, lost permission and disposal suppress stale work',()=>{
  const h=harness();
  const router=h.router;
  router.pickup(false);
  h.send(fader,1);h.send(fader,.3);h.send(pos,.6);
  assert.equal(h.pending.size,1);
  router.reset('midi');
  h.advance(16);
  assert.deepEqual(h.output.at(-1),['mix.position',.6,'osc']);
  h.send(pos,.5);router.reset('osc');
  assert.equal(h.pending.size,0);
  router.bypass(true);
  h.send(play,1);
  assert.equal(h.signals.at(-1)[2],'Bypass');
  assert.equal(h.output.length,2);
  router.bypass(false);
  h.send(fader,.7);h.send(fader,.3);
  h.plan=compile(source.replace('cc(1,16)','cc(5,16)'));
  h.advance(30);
  assert.equal(h.output.length,3);
  h.send(fader,1);
  assert.equal(h.signals.at(-1)[2],'Unassigned');
  h.send(cc(16,5),.8);h.send(cc(16,5),.2);
  h.allowed=false;h.advance(100);
  assert.equal(h.output.length,4);
  h.allowed=true;
  h.send(cc(16,5),.5);h.send(cc(16,5),.3);
  assert.equal(h.pending.size,1);
  router.dispose();
  h.send(play,1);
  h.advance(300);
  assert.equal(h.output.length,5);
  assert.equal(h.pending.size,0);
});

test('Release cancels pending visual writes without dropping queued audio controls',()=>{
  const h=harness();
  for(const value of [1,.5]){
    h.send(scatter,value);
    h.send(pos,value);
  }
  h.router.cancelVisuals();
  h.advance(16);
  assert.deepEqual(h.output,[['ring.scatter',1,'midi'],['mix.position',1,'osc'],['mix.position',.5,'osc']]);
});

test('Held triggers stay latched across bypass, learning, pickup and unrelated score edits',()=>{
  const h=harness();
  h.router.bypass(true);h.send(play,1);
  h.router.bypass(false);h.send(play,1);
  h.router.pickup(false);h.send(play,1);
  h.plan=compile(source.replace('cc(1,16)','cc(5,16)'));
  h.send(play,1);
  h.send(play,0);
  h.router.learn(true);h.send(play,1);
  h.send(play,1);
  assert.deepEqual(h.output,[]);
  h.send(play,0);h.send(play,1);
  assert.deepEqual(h.output,[['mix.play',1,'midi']]);
});

test('Keeping a pass drains the final control value once and only once',()=>{
  const h=harness();
  h.router.pickup(false);
  for(const x of [.1,.38,.9]){
    h.send(fader,x);
    h.send(scatter,x);
  }
  h.router.flush();
  assert.equal(h.pending.size,0);
  h.advance(200);
  assert.deepEqual(h.output,[['mix.position',.1,'midi'],['ring.scatter',.1,'midi'],
    ['mix.position',.9,'midi'],['ring.scatter',.9,'midi']]);
});

test('Longplay records accepted timestamps before the live monitor timer, respecting pickup, bypass and held controls',()=>{
  const applied=[],recorded=[];
  let armed=true;
  const router=createPortRouter({core,plan:()=>defaultPlan,allowed:()=>armed,level:()=>.5,
    apply:(...row)=>applied.push(row),capture:(...row)=>recorded.push(row),
    signal(){},learned(){},now:()=>1,schedule:()=>0,cancel(){}});
  router.receive(fader,0,3); // unacquired
  router.receive(fader,.5,4);
  for(let i=0;i<8192;i++)router.receive(fader,i/8192,4.2+i*.0001);
  assert.equal(applied.length,1);
  assert.equal(recorded.length,8193);
  assert.deepEqual(recorded[1],['mix.position',0,'midi',4.2]);
  assert.deepEqual(recorded.at(-1),['mix.position',8191/8192,'midi',4.2+8191*.0001]);
  router.flush();
  assert.equal(applied.length,2);
  router.bypass(true);router.receive(pos,1,7);router.bypass(false);
  router.learn(true);router.receive(pos,.999,8);
  armed=false;router.receive(fader,.5,9);armed=true;
  router.receive(play,1,10);
  assert.equal(recorded.length,8193);
  router.receive(pos,.12345678901234566,11);
  assert.deepEqual(recorded.at(-1),['mix.position',.12345678901234566,'osc',11]);
  router.dispose();
});
