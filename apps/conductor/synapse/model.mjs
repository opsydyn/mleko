export const kinds=['spawn','think','tool','result','context','error','complete'];
export const inks=['#77ddff','#ff72a7','#7ef6cb','#b69aff','#ff8662','#ffd380'];
export const limit=20000, maxAgents=32;
export const bytes=8*1024*1024;
export const format=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(x=>String(x).padStart(2,'0')).join(':');
export async function makeSynapse(binary){
  const {instance:{exports:w}}=await WebAssembly.instantiate(binary,{});
  w.__wasm_call_ctors?.();
  const alloc=n=>w.blood_alloc(n,16)>>>0;
  const src=alloc(16384), wire=alloc(35*8), msg=alloc(256), pose=alloc(40);
  return {
    compile(text){
      const b=new TextEncoder().encode(text);
      if(b.length>16384)throw Error('Score exceeds 16 KiB');
      new Uint8Array(w.memory.buffer,src,b.length).set(b);
      const rc=w.mleko_synapse_compile(src,b.length,wire,35,msg,256);
      if(rc){
        const buf=new Uint8Array(w.memory.buffer,msg,256);
        const reason=new TextDecoder().decode(buf.subarray(0,buf.indexOf(0)));
        const line=new TextDecoder().decode(b.subarray(0,rc-1)).split('\n').length;
        throw Error('Line '+line+' · '+reason);
      }
      const values=new Float64Array(w.memory.buffer,wire,35);
      return Object.fromEntries(kinds.map((k,i)=>{
        const [mode,color,level,ms,hz]=values.slice(i*5,i*5+5);
        return [k,{mode,color:inks[color],level,ms,hz}];
      }));
    },
    pose(route,age,load){
      if(!w.mleko_synapse_pose(route.mode,route.level,route.ms,age,load,pose,5))throw Error('Invalid pose');
      const [energy,flow,bend,scale,density]=new Float64Array(w.memory.buffer,pose,5);
      return {energy,flow,bend,scale,density};
    }
  };
}

// A timeline owns one agent tree. Input carries public status summaries only.
// Copy an allowlist of fields so provider payloads never enter exports.
export class Timeline {
  rows=[];
  agents=new Map();
  get end(){return this.rows.at(-1)?.at??0}
  add(raw){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Expected an event object');
    const {agent,at,type,parent,load}=raw;
    if(this.rows.length>=limit)throw Error('Event limit reached');
    if(!Number.isSafeInteger(at)||at<this.end||at>86400000)throw Error('Use increasing milliseconds within 24 hours');
    if(typeof agent!=='string'||!agent.trim()||agent.length>40||/[\u0000-\u001f]/.test(agent))throw Error('Invalid agent name');
    if(!kinds.includes(type))throw Error('Unknown event type');
    const summary=raw.summary??'';
    if(typeof summary!=='string'||summary.length>160)throw Error('Use a short public summary');
    const row={agent,at,type,summary};
    if(load!==undefined){
      if(!Number.isFinite(load)||load<0||load>1)throw Error('Load must be between 0 and 1');
      row.load=load;
    }else if(type==='context')throw Error('Context needs a load fraction');
    let node=this.agents.get(agent);
    if(type==='spawn'){
      if(node||this.agents.size>=maxAgents)throw Error('Duplicate agent or more than 32 agents');
      if(this.agents.size){
        const owner=this.agents.get(parent);
        if(!owner||owner.history.at(-1).type==='complete')throw Error('Expected an active parent');
        row.parent=parent;
      }else if(parent!=null)throw Error('The first agent must be the root');
      node={id:agent,parent:row.parent,index:this.agents.size,history:[]};
      this.agents.set(agent,node);
    }else if(!node||node.history.at(-1).type==='complete'||parent!=null)throw Error('Spawn the agent first. Only spawn takes a parent.');
    const prev=node.history.at(-1);
    node.history.push({...row,load:load??prev?.load??0,measured:load!==undefined||!!prev?.measured});
    this.rows.push(row);
    return row;
  }
  snapshot(at){
    const nodes=[];
    for(const node of this.agents.values()){
      const index=upper(node.history,at)-1;
      if(index<0)break;
      const event=node.history[index];
      nodes.push({...event,index:node.index,parent:node.parent,age:at-event.at,count:index+1});
    }
    return nodes;
  }
  serialize(){return this.rows.map(r=>JSON.stringify(r)).join('\n')+'\n'}
}
export function upper(rows,t){
  let a=0,b=rows.length;
  while(a<b){const m=(a+b)>>>1;if(rows[m].at<=t)a=m+1;else b=m}
  return a;
}
export function readTrace(text){
  if(new TextEncoder().encode(text).length>bytes)throw Error('Trace exceeds 8 MiB');
  const log=new Timeline();
  for(const [i,line] of text.split(/\r?\n/).entries()){
    if(!line.trim())continue;
    try{log.add(JSON.parse(line))}catch(e){throw Error('Line '+(i+1)+' · '+(e instanceof SyntaxError?'Invalid JSON':e.message))}
  }
  if(!log.rows.length)throw Error('Empty trace');
  return log;
}
